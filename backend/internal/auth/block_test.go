package auth_test

import (
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
)

const (
	blockedAna   = "ana@x.com"
	blockedTitle = "Seu acesso está bloqueado. Para voltar, fale com quem convidou você."
)

func blockPath(id string) string { return guestsPath + "/" + id + "/block" }

func (a *testAPI) accountID(t *testing.T, email string) string {
	t.Helper()
	return a.text(t, `SELECT id::text FROM account WHERE email = '`+email+`'`)
}

func (b *browser) block(id string) *http.Response {
	b.t.Helper()
	return b.do(http.MethodPut, blockPath(id))
}

func (b *browser) mustBlock(id string) {
	b.t.Helper()
	b.wantStatus(http.StatusNoContent, http.MethodPut, blockPath(id))
}

func (a *testAPI) sessionsOf(t *testing.T, id string) int {
	t.Helper()
	return a.count(t, "session WHERE account_id = '"+id+"'")
}

// accountAsSaved is every column of the account but the block mark, to prove that blocking erases nothing.
func (a *testAPI) accountAsSaved(t *testing.T, id string) string {
	t.Helper()
	return a.text(t, `SELECT (to_jsonb(account) - 'blocked_at')::text FROM account WHERE id = '`+id+`'`)
}

// ownerAndGuest is an API with an owner and ana@x.com, each logged in on one browser.
func ownerAndGuest(t *testing.T) (api *testAPI, owner, ana *browser, anaID string) {
	t.Helper()
	api = newAPI(t, withOwner)
	owner = api.ownerBrowser(t)
	ana = api.guestBrowser(t, blockedAna)
	return api, owner, ana, api.accountID(t, blockedAna)
}

// C15: a lost phone or a second computer must not keep the person in, and nothing of theirs is lost.
func TestBlockingEndsEverySessionOfThePersonAndNothingElse(t *testing.T) {
	api, owner, phone, id := ownerAndGuest(t)
	laptop := api.browser(t)
	laptop.login(blockedAna)
	other := api.guestBrowser(t, "lia@exemplo.com")
	api.exec(t, `INSERT INTO application (account_id, idempotency_key, company, role, platform, search_text, sent_at, updated_at)
		VALUES ($1, 'chave-de-teste', 'Empresa Exemplo', 'Cargo', 'Gupy', 'empresa exemplo', now(), now())`, id)
	before := api.accountAsSaved(t, id)

	response := owner.block(id)

	if response.StatusCode != http.StatusNoContent || response.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("got %d with Cache-Control %q", response.StatusCode, response.Header.Get("Cache-Control"))
	}
	for _, device := range []*browser{phone, laptop} {
		wantProblem(t, device.do(http.MethodGet, accountPath), http.StatusUnauthorized, "sem_sessao")
	}
	if left := api.sessionsOf(t, id); left != 0 {
		t.Errorf("%d sessions of the blocked person stayed", left)
	}
	other.wantStatus(http.StatusOK, http.MethodGet, accountPath)
	owner.wantStatus(http.StatusOK, http.MethodGet, accountPath)
	if after := api.accountAsSaved(t, id); after != before {
		t.Errorf("the account changed: %s became %s", before, after)
	}
	if marked := api.count(t, "account WHERE blocked_at IS NOT NULL"); marked != 1 {
		t.Errorf("%d accounts are marked as blocked, want 1", marked)
	}
	if kept := api.count(t, "application"); kept != 1 {
		t.Errorf("the applications of the person are %d, want 1", kept)
	}
}

// A second tap, or a screen that was open for long, asks again for what is already done.
func TestBlockingAndUnblockingTwiceAnswerTheSame(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	owner.mustBlock(id)
	first := api.text(t, `SELECT blocked_at::text FROM account WHERE id = '`+id+`'`)

	owner.mustBlock(id)

	if again := api.text(t, `SELECT blocked_at::text FROM account WHERE id = '`+id+`'`); again != first {
		t.Errorf("blocked since %s became %s", first, again)
	}
	owner.wantStatus(http.StatusNoContent, http.MethodDelete, blockPath(id))
	owner.wantStatus(http.StatusNoContent, http.MethodDelete, blockPath(id))
}

// C17: unblocking gives the access back with the same password, and never an old session.
func TestUnblockedPersonLogsInWithTheSamePasswordAndOldSessionsStayDead(t *testing.T) {
	_, owner, ana, id := ownerAndGuest(t)
	owner.mustBlock(id)

	owner.wantStatus(http.StatusNoContent, http.MethodDelete, blockPath(id))

	wantProblem(t, ana.do(http.MethodGet, accountPath), http.StatusUnauthorized, "sem_sessao")
	if response := ana.enter(blockedAna, goodSecret); response.StatusCode != http.StatusOK {
		t.Fatalf("logging in after being unblocked answered %d", response.StatusCode)
	}
	ana.wantStatus(http.StatusOK, http.MethodGet, accountPath)
}

// C16: whoever proves they are the person learns why they cannot enter.
func TestBlockedPersonWithTheRightPasswordIsToldAndGetsNoSession(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	owner.mustBlock(id)
	api.failedAt(t, blockedAna, 3, time.Minute)
	// The same browser is logged in as somebody else, who has nothing to do with this block.
	shared := api.guestBrowser(t, "lia@exemplo.com")

	response := shared.enter(blockedAna, goodSecret)

	if response.StatusCode != http.StatusForbidden || len(response.Cookies()) != 0 {
		t.Fatalf("got %d with %d cookies", response.StatusCode, len(response.Cookies()))
	}
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(body), `"codigo":"acesso_bloqueado"`) || !strings.Contains(string(body), blockedTitle) {
		t.Errorf("answered %s", body)
	}
	if left := api.sessionsOf(t, id); left != 0 {
		t.Errorf("%d sessions were opened", left)
	}
	// The right password erases the counted errors, as it always does: the answer must be saved, not rolled back.
	if counted := api.count(t, "login_failure"); counted != 0 {
		t.Errorf("%d errors stayed counted", counted)
	}
	shared.wantStatus(http.StatusOK, http.MethodGet, accountPath)
}

// Without the password nobody learns that an account exists or is blocked.
func TestBlockedPersonWithAWrongPasswordGetsTheCommonAnswer(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	owner.mustBlock(id)

	var answers []string
	for _, email := range []string{blockedAna, "ninguem@x.com"} {
		response := api.browser(t).enter(email, wrongSecret)
		body, err := io.ReadAll(response.Body)
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != http.StatusUnauthorized {
			t.Fatalf("%s: got %d %s", email, response.StatusCode, body)
		}
		answers = append(answers, string(body))
	}

	if answers[0] != answers[1] {
		t.Errorf("the answers tell the accounts apart: %q and %q", answers[0], answers[1])
	}
	if counted := api.count(t, "login_failure"); counted != 2 {
		t.Errorf("%d errors counted, want one for each email", counted)
	}
}

func TestLoginLimitAnswersBeforeTheBlock(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	owner.mustBlock(id)
	api.failedAt(t, blockedAna, 10, time.Minute)

	wantProblem(t, api.browser(t).enter(blockedAna, goodSecret), http.StatusTooManyRequests, "muitas_tentativas")
}

func TestBlockingSomeoneWhoIsNotOnTheListSaysSo(t *testing.T) {
	_, owner, _, _ := ownerAndGuest(t)

	for _, id := range []string{"01a275da-ccea-77a1-a09b-000000000000", "not-an-id"} {
		for _, method := range []string{http.MethodPut, http.MethodDelete} {
			response := owner.do(method, blockPath(id))
			body, err := io.ReadAll(response.Body)
			if err != nil {
				t.Fatal(err)
			}
			if response.StatusCode != http.StatusNotFound || !strings.Contains(string(body), `"codigo":"nao_encontrado"`) ||
				!strings.Contains(string(body), "Esta pessoa não está na lista.") {
				t.Errorf("%s %s got %d %s", method, id, response.StatusCode, body)
			}
		}
	}
}

// C18: blocking the owner would leave the app with nobody able to undo it.
func TestTheOwnerCannotBeBlocked(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	id := api.text(t, `SELECT id::text FROM account WHERE owner`)

	for _, written := range []string{id, strings.ToUpper(id)} {
		response := owner.block(written)
		body, err := io.ReadAll(response.Body)
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != http.StatusConflict || !strings.Contains(string(body), `"codigo":"conflito"`) ||
			!strings.Contains(string(body), "O dono do app não pode ser bloqueado.") {
			t.Errorf("%s: got %d %s", written, response.StatusCode, body)
		}
	}

	if marked := api.count(t, "account WHERE blocked_at IS NOT NULL"); marked != 0 {
		t.Errorf("the owner was marked as blocked")
	}
	owner.wantStatus(http.StatusOK, http.MethodGet, accountPath)
}

// The route refuses the owner first. The query refuses too, so that no other caller can ever lock the owner out.
func TestBlockQueryNeverMarksTheOwner(t *testing.T) {
	api := newAPI(t, withOwner)
	api.ownerBrowser(t)
	id := api.text(t, `SELECT id::text FROM account WHERE owner`)

	marked, err := queries.New(api.pool).BlockAccount(t.Context(), id)

	if err != nil || marked != 0 {
		t.Errorf("got %d rows and error %v, want no row", marked, err)
	}
	if saved := api.count(t, "account WHERE blocked_at IS NOT NULL"); saved != 0 {
		t.Errorf("the owner was marked as blocked")
	}
}

func TestGuestListSaysWhoIsBlocked(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	api.guestBrowser(t, "lia@exemplo.com")
	owner.mustBlock(id)

	list := decode[struct {
		People []struct {
			Email   string `json:"email"`
			Blocked *bool  `json:"bloqueada"`
		} `json:"pessoas"`
	}](t, owner.wantStatus(http.StatusOK, http.MethodGet, guestsPath))

	blocked := map[string]bool{}
	for _, person := range list.People {
		if person.Blocked == nil {
			t.Fatalf("%s came without bloqueada", person.Email)
		}
		blocked[person.Email] = *person.Blocked
	}
	if len(blocked) != 3 || !blocked[blockedAna] || blocked["lia@exemplo.com"] {
		t.Errorf("blocked is %v", blocked)
	}
}

// The second lock: a session that somehow stayed is refused all the same.
func TestSessionOfABlockedAccountIsRefused(t *testing.T) {
	api, _, ana, id := ownerAndGuest(t)
	api.exec(t, `UPDATE account SET blocked_at = now() WHERE id = $1`, id)

	wantProblem(t, ana.do(http.MethodGet, accountPath), http.StatusUnauthorized, "sem_sessao")
}

// Half a block would be worse than none: the screen would say "blocked" with the person still in.
func TestBlockThatCannotEndTheSessionsChangesNothing(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	api.exec(t, `CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE 'no'; END $$`)
	api.exec(t, `CREATE TRIGGER refuse BEFORE DELETE ON session FOR EACH STATEMENT EXECUTE FUNCTION refuse()`)

	wantProblem(t, owner.block(id), http.StatusInternalServerError, "erro_interno")

	if marked := api.count(t, "account WHERE blocked_at IS NOT NULL"); marked != 0 {
		t.Errorf("the block stayed without ending the sessions")
	}
}

// The login arrives while the block is being saved: it must wait and see the block.
func TestLoginDuringABlockOpensNoSession(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	// This stops the block after it marked the account and before it could end the sessions.
	release := api.hold(t, `LOCK TABLE session IN SHARE MODE`)

	blocked := make(chan int, 1)
	go func() { blocked <- owner.block(id).StatusCode }()
	api.waitForLocks(t, 1)
	other := api.browser(t)
	entered := make(chan *http.Response, 1)
	go func() { entered <- other.enter(blockedAna, goodSecret) }()
	api.waitForLocks(t, 2)
	release()

	if status := receive(t, blocked); status != http.StatusNoContent {
		t.Errorf("blocking answered %d", status)
	}
	wantProblem(t, receive(t, entered), http.StatusForbidden, "acesso_bloqueado")
	if left := api.sessionsOf(t, id); left != 0 {
		t.Errorf("%d sessions of the blocked person stayed", left)
	}
}

// The block arrives while the login is being saved: it must wait and then end the new session.
func TestBlockDuringALoginEndsTheNewSession(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	// The trigger stops the login after it looked at the block and before it commits.
	api.exec(t, `CREATE FUNCTION wait_for_the_test() RETURNS trigger LANGUAGE plpgsql AS
		$$ BEGIN PERFORM pg_advisory_xact_lock(7); RETURN NEW; END $$`)
	api.exec(t, `CREATE TRIGGER hold AFTER INSERT ON session FOR EACH ROW EXECUTE FUNCTION wait_for_the_test()`)
	release := api.hold(t, `SELECT pg_advisory_xact_lock(7)`)

	other := api.browser(t)
	entered := make(chan int, 1)
	go func() { entered <- other.enter(blockedAna, goodSecret).StatusCode }()
	api.waitForLocks(t, 1)
	blocked := make(chan int, 1)
	go func() { blocked <- owner.block(id).StatusCode }()
	api.waitForLocks(t, 2)
	release()

	if status := receive(t, entered); status != http.StatusOK {
		t.Errorf("logging in answered %d", status)
	}
	if status := receive(t, blocked); status != http.StatusNoContent {
		t.Errorf("blocking answered %d", status)
	}
	if left := api.sessionsOf(t, id); left != 0 {
		t.Errorf("%d sessions of the blocked person stayed", left)
	}
	wantProblem(t, other.do(http.MethodGet, accountPath), http.StatusUnauthorized, "sem_sessao")
}
