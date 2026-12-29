package auth_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/lucasmarujo/FastApply/backend/internal/auth"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const (
	passwordPath = "/v1/auth/password"
	newSecret    = "senha-nova-de-teste"

	emergencyCode = "emergency-code-0123456789abcdef_ABC"
	nextEmergency = "next-emergency-code-0123456789_xyz"

	ownerEmail = "dona@exemplo.com"
)

func resetPath(id string) string { return guestsPath + "/" + id + "/password-reset" }

func withEmergencyCode(code string) func(*auth.Config) {
	return func(cfg *auth.Config) { cfg.OwnerPasswordCode = code }
}

// restarted is the same database behind an API started again, with this configuration.
func (a *testAPI) restarted(t *testing.T, changes ...func(*auth.Config)) *testAPI {
	t.Helper()
	other := *a
	cfg := auth.Config{PublicURL: parse(t, "http://localhost:8080"), PortalURL: parse(t, portal), Proxies: 1}
	for _, change := range changes {
		change(&cfg)
	}
	other.login = auth.New(cfg, a.pool, slogTo(a.logs))
	server := httptest.NewServer(servidor.Novo(slogTo(a.logs), other.login.Routes()...).Handler)
	t.Cleanup(server.Close)
	other.url = server.URL
	return &other
}

func (b *browser) generateReset(id string) *http.Response {
	b.t.Helper()
	return b.do(http.MethodPost, resetPath(id))
}

type createdReset struct {
	Link      string    `json:"link"`
	ExpiresAt time.Time `json:"expira_em"`
}

// mustReset gives the code that the generated link carries.
func (b *browser) mustReset(id string) string {
	b.t.Helper()
	response := b.generateReset(id)
	if response.StatusCode != http.StatusCreated {
		b.t.Fatalf("generating the link answered %d", response.StatusCode)
	}
	created := decode[createdReset](b.t, response)
	_, code, found := strings.Cut(created.Link, "/#nova-senha/")
	if !found || code == "" {
		b.t.Fatalf("the link carries no code: %q", created.Link)
	}
	return code
}

func (b *browser) changePassword(code, password string, headers ...string) *http.Response {
	b.t.Helper()
	return b.send(http.MethodPost, passwordPath, object(b.t, map[string]any{"link": code, "senha": password}), headers...)
}

// change sends from an address of its own, so that dead codes of one test never add up to a block.
func (a *testAPI) change(t *testing.T, code, password string) *http.Response {
	t.Helper()
	return a.browser(t).changePassword(code, password, "X-Forwarded-For", newAddress())
}

func (a *testAPI) mustChange(t *testing.T, code, password string) {
	t.Helper()
	if response := a.change(t, code, password); response.StatusCode != http.StatusNoContent {
		t.Fatalf("changing the password answered %d", response.StatusCode)
	}
}

func (a *testAPI) wantPassword(t *testing.T, email, works, fails string) {
	t.Helper()
	if response := a.browser(t).enter(email, works); response.StatusCode != http.StatusOK {
		t.Errorf("%s: the password that must work answered %d", email, response.StatusCode)
	}
	if response := a.browser(t).enter(email, fails); response.StatusCode != http.StatusUnauthorized {
		t.Errorf("%s: the password that must fail answered %d", email, response.StatusCode)
	}
}

func (a *testAPI) passwordHash(t *testing.T, email string) string {
	t.Helper()
	return a.text(t, `SELECT password_hash FROM account WHERE email = '`+email+`'`)
}

func wantDeadLink(t *testing.T, response *http.Response) {
	t.Helper()
	if len(response.Cookies()) != 0 {
		t.Error("a dead link set a cookie")
	}
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != http.StatusGone || !strings.Contains(string(body), `"codigo":"link_invalido"`) ||
		!strings.Contains(string(body), `"detail":"Este link não vale mais."`) {
		t.Errorf("got %d %s, want 410 link_invalido", response.StatusCode, body)
	}
}

func wantRefusal(t *testing.T, response *http.Response, status int, code, detail string) {
	t.Helper()
	body := decode[refusal](t, response)
	if response.StatusCode != status || body.Code != code || body.Detail != detail {
		t.Errorf("got %d %+v, want %d %s %q", response.StatusCode, body, status, code, detail)
	}
}

// C13: the owner gets a link to send by hand. It lasts one hour and the database never holds it.
func TestOwnerGeneratesAPasswordLinkForAGuest(t *testing.T) {
	api := newAPI(t, withOwner, withPortal)
	owner := api.ownerBrowser(t)
	api.guestBrowser(t, blockedAna)
	id := api.accountID(t, blockedAna)

	response := owner.generateReset(id)

	if response.StatusCode != http.StatusCreated || response.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("got %d with Cache-Control %q", response.StatusCode, response.Header.Get("Cache-Control"))
	}
	created := decode[createdReset](t, response)
	// 32 random bytes are 43 characters.
	code, found := strings.CutPrefix(created.Link, "https://portal.exemplo/#nova-senha/")
	if !found || len(code) != 43 {
		t.Fatalf("unexpected link: %q", created.Link)
	}
	if left := time.Until(created.ExpiresAt); left < 59*time.Minute || left > time.Hour+time.Minute {
		t.Errorf("the link lasts %v", left)
	}
	if held := api.count(t, "password_reset WHERE account_id = '"+id+"' AND token_hash = sha256('"+code+"'::bytea)"); held != 1 {
		t.Errorf("%d rows hold the hash of the code", held)
	}
	if saved := api.text(t, `SELECT password_reset::text FROM password_reset`); strings.Contains(saved, code) {
		t.Errorf("the database holds the code: %s", saved)
	}
}

func TestPasswordLinkIsOnlyForAGuestWhoCanEnter(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	ownerID := api.text(t, `SELECT id::text FROM account WHERE owner`)

	for _, unknown := range []string{"01a275da-ccea-77a1-a09b-000000000000", "not-an-id"} {
		wantRefusal(t, owner.generateReset(unknown), http.StatusNotFound, "nao_encontrado", "Esta pessoa não está na lista.")
	}
	for _, written := range []string{ownerID, strings.ToUpper(ownerID)} {
		wantRefusal(t, owner.generateReset(written), http.StatusConflict, "conflito",
			"Para a sua conta, use o código de emergência do servidor.")
	}
	owner.mustBlock(id)
	wantRefusal(t, owner.generateReset(id), http.StatusConflict, "conflito", "Desbloqueie a pessoa antes de gerar o link.")

	if saved := api.count(t, "password_reset"); saved != 0 {
		t.Errorf("%d links were saved by refused requests", saved)
	}
}

// Whoever gets a link can take the account, so only the owner, on the portal itself, can make one.
func TestOnlyTheOwnerGeneratesPasswordLinks(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	other := api.guestBrowser(t, "lia@exemplo.com")

	response := other.generateReset(id)
	if response.Header.Get("Cache-Control") != "no-store" {
		t.Errorf("Cache-Control %q", response.Header.Get("Cache-Control"))
	}
	wantProblem(t, response, http.StatusForbidden, "so_dono")
	wantProblem(t, api.browser(t).generateReset(id), http.StatusUnauthorized, "sem_sessao")
	for _, headers := range [][]string{
		{"Sec-Fetch-Site", "cross-site", "Origin", "https://evil.test"},
		{"Origin", "https://evil.test"},
	} {
		wantProblem(t, owner.do(http.MethodPost, resetPath(id), headers...), http.StatusForbidden, "origem_recusada")
	}
	if saved := api.count(t, "password_reset"); saved != 0 {
		t.Errorf("%d links were saved by refused requests", saved)
	}
}

// C14: the old password, every open session and the link itself end together. Nobody is logged in by the link.
func TestChangingThePasswordEndsEverySessionAndTheLink(t *testing.T) {
	api, owner, phone, id := ownerAndGuest(t)
	laptop := api.browser(t)
	laptop.login(blockedAna)
	other := api.guestBrowser(t, "lia@exemplo.com")
	code := owner.mustReset(id)
	// Who forgot the password has usually also blocked the login by trying.
	api.failedAt(t, blockedAna, 10, time.Minute)
	b := api.browser(t)

	response := b.changePassword(code, newSecret)

	if response.StatusCode != http.StatusNoContent || response.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("got %d with Cache-Control %q", response.StatusCode, response.Header.Get("Cache-Control"))
	}
	if len(response.Cookies()) != 0 || b.cookie("fa_sessao") != "" {
		t.Error("changing the password logged the person in")
	}
	for _, device := range []*browser{phone, laptop} {
		wantProblem(t, device.do(http.MethodGet, accountPath), http.StatusUnauthorized, "sem_sessao")
	}
	if left := api.sessionsOf(t, id); left != 0 {
		t.Errorf("%d sessions stayed", left)
	}
	other.wantStatus(http.StatusOK, http.MethodGet, accountPath)
	owner.wantStatus(http.StatusOK, http.MethodGet, accountPath)
	api.wantPassword(t, blockedAna, newSecret, goodSecret)
	api.wantPassword(t, "lia@exemplo.com", goodSecret, newSecret)
	wantDeadLink(t, api.change(t, code, "outra-senha-de-teste"))
	api.wantPassword(t, blockedAna, newSecret, "outra-senha-de-teste")
}

// The same words for every dead link, so nobody learns which ones existed.
func TestEveryDeadLinkGetsTheSameAnswer(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	before := api.passwordHash(t, blockedAna)

	expired := owner.mustReset(id)
	api.exec(t, `UPDATE password_reset SET expires_at = now() - interval '1 second'`)
	wantDeadLink(t, api.change(t, expired, newSecret))

	replaced := owner.mustReset(id)
	current := owner.mustReset(id)
	wantDeadLink(t, api.change(t, replaced, newSecret))

	for _, invented := range []string{"", "abc", strings.Repeat("A", 43), current + "x", "#nova-senha/" + current, "\x00", emergencyCode, ownerCode} {
		wantDeadLink(t, api.change(t, invented, newSecret))
	}

	// A link of someone who is blocked is dead even when the row is still there.
	api.exec(t, `UPDATE account SET blocked_at = now() WHERE id = $1`, id)
	wantDeadLink(t, api.change(t, current, newSecret))

	if after := api.passwordHash(t, blockedAna); after != before {
		t.Error("a dead link changed the password")
	}
}

// C6: a refused password costs nothing, and the same link still works.
func TestShortPasswordKeepsTheLinkValid(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)

	for _, short := range []string{"", "1234567", strings.Repeat("a", 257)} {
		named := wrongFields(t, api.change(t, code, short))
		if _, found := named["senha"]; !found || len(named) != 1 {
			t.Errorf("a password of %d characters named %v", len(short), named)
		}
	}

	api.mustChange(t, code, newSecret)
}

func TestChangePasswordSaysWhichFieldIsMissing(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)

	named := wrongFields(t, b.send(http.MethodPost, passwordPath, `{}`))

	if named["link"] == "" || named["senha"] == "" || len(named) != 2 {
		t.Errorf("named %v", named)
	}
	wantProblem(t, b.send(http.MethodPost, passwordPath, "not json"), http.StatusBadRequest, "dados_invalidos")
	wantProblem(t, b.send(http.MethodPost, passwordPath, `{"link":"`+strings.Repeat("a", 128<<10)+`"}`),
		http.StatusRequestEntityTooLarge, "pedido_grande")
}

func TestOtherWebsitesCannotChangeThePassword(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)
	before := api.passwordHash(t, blockedAna)

	for _, headers := range [][]string{
		{"Sec-Fetch-Site", "cross-site", "Origin", "https://evil.test"},
		{"Origin", "https://evil.test"},
	} {
		wantProblem(t, api.browser(t).changePassword(code, newSecret, headers...), http.StatusForbidden, "origem_recusada")
	}

	if after := api.passwordHash(t, blockedAna); after != before {
		t.Error("another website changed the password")
	}
	api.mustChange(t, code, newSecret)
}

func TestBusyHashingKeepsTheLinkValid(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)
	held := holdHashing(t, api)
	answers := make(chan *http.Response, hashingCeiling)
	for _, name := range []string{"um", "dois", "tres", "quatro"} {
		api.invite(t, name+"@x.com", name, time.Hour)
		held.create(t, api, name, answers)
	}
	for range hashingCeiling {
		receive(t, held.started)
	}

	wantBusy(t, api.change(t, code, newSecret))

	held.release()
	for range hashingCeiling {
		receive(t, answers)
	}
	api.mustChange(t, code, newSecret)
}

// Blocking erases the link, and unblocking does not bring it back.
func TestBlockingErasesThePasswordLink(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)
	lia := "lia@exemplo.com"
	api.guestBrowser(t, lia)
	kept := owner.mustReset(api.accountID(t, lia))

	owner.mustBlock(id)

	if left := api.count(t, "password_reset WHERE account_id = '"+id+"'"); left != 0 {
		t.Errorf("%d links of the blocked person stayed", left)
	}
	owner.wantStatus(http.StatusNoContent, http.MethodDelete, blockPath(id))
	wantDeadLink(t, api.change(t, code, newSecret))
	api.mustChange(t, kept, newSecret)
}

func (a *testAPI) wantBlockedWithoutLink(t *testing.T, id string) {
	t.Helper()
	if marked := a.count(t, "account WHERE blocked_at IS NOT NULL AND id = '"+id+"'"); marked != 1 {
		t.Error("the person is not blocked")
	}
	if left := a.count(t, "password_reset"); left != 0 {
		t.Errorf("%d links of a blocked person stayed", left)
	}
}

func TestLinkGeneratedWhileThePersonIsBeingBlocked(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	// This stops the block after it marked the account and before it could erase the link.
	release := api.hold(t, `LOCK TABLE password_reset IN SHARE MODE`)

	blocked := make(chan int, 1)
	go func() { blocked <- owner.block(id).StatusCode }()
	api.waitForLocks(t, 1)
	generated := make(chan *http.Response, 1)
	go func() { generated <- owner.generateReset(id) }()
	api.waitForLocks(t, 2)
	release()

	if status := receive(t, blocked); status != http.StatusNoContent {
		t.Errorf("blocking answered %d", status)
	}
	wantProblem(t, receive(t, generated), http.StatusConflict, "conflito")
	api.wantBlockedWithoutLink(t, id)
}

func TestBlockArrivingWhileALinkIsBeingGenerated(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	// This stops the generation after it looked at the account and before it saves the link.
	release := api.hold(t, `LOCK TABLE password_reset IN SHARE MODE`)

	generated := make(chan int, 1)
	go func() { generated <- owner.generateReset(id).StatusCode }()
	api.waitForLocks(t, 1)
	blocked := make(chan int, 1)
	go func() { blocked <- owner.block(id).StatusCode }()
	api.waitForLocks(t, 2)
	release()

	if status := receive(t, generated); status != http.StatusCreated {
		t.Errorf("generating answered %d", status)
	}
	if status := receive(t, blocked); status != http.StatusNoContent {
		t.Errorf("blocking answered %d", status)
	}
	api.wantBlockedWithoutLink(t, id)
}

func TestPasswordChangeArrivingWhileThePersonIsBeingBlocked(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)
	before := api.passwordHash(t, blockedAna)
	// This stops the block after it marked the account and before it could end the sessions.
	release := api.hold(t, `LOCK TABLE session IN SHARE MODE`)

	blocked := make(chan int, 1)
	go func() { blocked <- owner.block(id).StatusCode }()
	api.waitForLocks(t, 1)
	changed := make(chan *http.Response, 1)
	go func() { changed <- api.change(t, code, newSecret) }()
	api.waitForLocks(t, 2)
	release()

	if status := receive(t, blocked); status != http.StatusNoContent {
		t.Errorf("blocking answered %d", status)
	}
	wantDeadLink(t, receive(t, changed))
	if after := api.passwordHash(t, blockedAna); after != before {
		t.Error("the password of a blocked person changed")
	}
	api.wantBlockedWithoutLink(t, id)
}

func TestBlockArrivingWhileThePasswordIsBeingChanged(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)
	before := api.passwordHash(t, blockedAna)
	// This stops the change after it saved the password and before it could end the sessions.
	release := api.hold(t, `LOCK TABLE session IN SHARE MODE`)

	changed := make(chan int, 1)
	go func() { changed <- api.change(t, code, newSecret).StatusCode }()
	api.waitForLocks(t, 1)
	blocked := make(chan int, 1)
	go func() { blocked <- owner.block(id).StatusCode }()
	api.waitForLocks(t, 2)
	release()

	if status := receive(t, changed); status != http.StatusNoContent {
		t.Errorf("changing answered %d", status)
	}
	if status := receive(t, blocked); status != http.StatusNoContent {
		t.Errorf("blocking answered %d", status)
	}
	if after := api.passwordHash(t, blockedAna); after == before {
		t.Error("the password did not change")
	}
	if left := api.sessionsOf(t, id); left != 0 {
		t.Errorf("%d sessions stayed", left)
	}
	api.wantBlockedWithoutLink(t, id)
}

// The old password was already accepted when it was replaced: it must not open a session.
func TestLoginCheckedWithThePasswordThatIsBeingReplacedOpensNoSession(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)
	api.exec(t, `DELETE FROM session WHERE account_id = $1`, id)
	verified, resume := make(chan struct{}, 1), make(chan struct{})
	free := sync.OnceFunc(func() { close(resume) })
	t.Cleanup(free)
	api.login.WrapVerify(func(verify func(string, string) (bool, error)) func(string, string) (bool, error) {
		return func(stored, password string) (bool, error) {
			matches, err := verify(stored, password)
			verified <- struct{}{}
			<-resume
			return matches, err
		}
	})
	b := api.browser(t)
	entered := make(chan *http.Response, 1)
	go func() { entered <- b.enter(blockedAna, goodSecret) }()
	receive(t, verified)
	// This stops the change after it saved the new password and before it commits.
	release := api.hold(t, `LOCK TABLE session IN SHARE MODE`)
	changed := make(chan int, 1)
	go func() { changed <- api.change(t, code, newSecret).StatusCode }()
	api.waitForLocks(t, 1)
	free()
	api.waitForLocks(t, 2)
	release()

	if status := receive(t, changed); status != http.StatusNoContent {
		t.Errorf("changing answered %d", status)
	}
	response := receive(t, entered)
	if len(response.Cookies()) != 0 {
		t.Error("a session cookie was set")
	}
	wantProblem(t, response, http.StatusUnauthorized, "credenciais_invalidas")
	if left := api.sessionsOf(t, id); left != 0 {
		t.Errorf("%d sessions were opened with the old password", left)
	}
	if counted := api.count(t, "login_failure"); counted != 1 {
		t.Errorf("%d errors counted, want the one of this login", counted)
	}
	api.wantOriginAttempts(t, 1)
}

func TestPasswordChangeArrivingWhileALoginIsBeingSavedEndsTheNewSession(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)
	// The trigger stops the login after it looked at the password and before it commits.
	api.exec(t, `CREATE FUNCTION wait_for_the_test() RETURNS trigger LANGUAGE plpgsql AS
		$$ BEGIN PERFORM pg_advisory_xact_lock(7); RETURN NEW; END $$`)
	api.exec(t, `CREATE TRIGGER hold AFTER INSERT ON session FOR EACH ROW EXECUTE FUNCTION wait_for_the_test()`)
	release := api.hold(t, `SELECT pg_advisory_xact_lock(7)`)

	b := api.browser(t)
	entered := make(chan int, 1)
	go func() { entered <- b.enter(blockedAna, goodSecret).StatusCode }()
	api.waitForLocks(t, 1)
	changed := make(chan int, 1)
	go func() { changed <- api.change(t, code, newSecret).StatusCode }()
	api.waitForLocks(t, 2)
	release()

	if status := receive(t, entered); status != http.StatusOK {
		t.Errorf("logging in answered %d", status)
	}
	if status := receive(t, changed); status != http.StatusNoContent {
		t.Errorf("changing answered %d", status)
	}
	if left := api.sessionsOf(t, id); left != 0 {
		t.Errorf("%d sessions stayed", left)
	}
	wantProblem(t, b.do(http.MethodGet, accountPath), http.StatusUnauthorized, "sem_sessao")
}

// changeTwiceAtOnce keeps both requests past the first look at the code, so that only the save can tell them apart.
func changeTwiceAtOnce(t *testing.T, api *testAPI, code, email string) {
	t.Helper()
	held := holdHashing(t, api)
	passwords := []string{"primeira-senha-de-teste", "segunda-senha-de-teste"}
	answers := map[string]chan *http.Response{}
	for _, password := range passwords {
		answer := make(chan *http.Response, 1)
		answers[password] = answer
		held.requests.Go(func() { answer <- api.change(t, code, password) })
	}
	for range passwords {
		receive(t, held.started)
	}
	held.release()

	var won, lost []string
	for _, password := range passwords {
		switch response := receive(t, answers[password]); response.StatusCode {
		case http.StatusNoContent:
			won = append(won, password)
		case http.StatusGone:
			wantDeadLink(t, response)
			lost = append(lost, password)
		default:
			t.Fatalf("got %d", response.StatusCode)
		}
	}
	if len(won) != 1 || len(lost) != 1 {
		t.Fatalf("%d changes passed and %d were refused, want one of each", len(won), len(lost))
	}
	api.wantPassword(t, email, won[0], lost[0])
}

func TestOneLinkUsedTwiceAtOnceChangesThePasswordOnce(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)

	changeTwiceAtOnce(t, api, owner.mustReset(id), blockedAna)
}

// The link is read again when it is spent: it can die while the password is hashed.
func TestLinkThatDiesWhileThePasswordIsHashedChangesNothing(t *testing.T) {
	for name, kill := range map[string]string{
		"expired":  `UPDATE password_reset SET expires_at = now() - interval '1 second'`,
		"replaced": `UPDATE password_reset SET token_hash = '\x01'`,
		"erased":   `DELETE FROM password_reset`,
	} {
		t.Run(name, func(t *testing.T) {
			api, owner, ana, id := ownerAndGuest(t)
			code := owner.mustReset(id)
			before := api.passwordHash(t, blockedAna)
			api.login.WrapHash(func(hash func(string) string) func(string) string {
				return func(password string) string {
					if _, err := api.pool.Exec(t.Context(), kill); err != nil {
						t.Error(err)
					}
					return hash(password)
				}
			})

			wantDeadLink(t, api.change(t, code, newSecret))

			if after := api.passwordHash(t, blockedAna); after != before {
				t.Error("the password changed")
			}
			ana.wantStatus(http.StatusOK, http.MethodGet, accountPath)
		})
	}
}

func TestTwoLinksGeneratedAtOnceLeaveOnlyOneValid(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	release := api.hold(t, `LOCK TABLE password_reset IN SHARE MODE`)
	codes := make(chan string, 2)
	for range 2 {
		go func() { codes <- owner.mustReset(id) }()
	}
	api.waitForLocks(t, 2)
	release()
	first, second := receive(t, codes), receive(t, codes)

	if saved := api.count(t, "password_reset"); saved != 1 {
		t.Errorf("%d links are saved, want 1", saved)
	}
	statuses := map[int]int{}
	statuses[api.change(t, first, newSecret).StatusCode]++
	statuses[api.change(t, second, newSecret).StatusCode]++
	if statuses[http.StatusNoContent] != 1 || statuses[http.StatusGone] != 1 {
		t.Errorf("got %v, want one 204 and one 410", statuses)
	}
}

// Dead codes have their own count per address, and nothing else adds to it.
func TestTenDeadCodesBlockTheAddressOnlyOnThePasswordRoute(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)
	b := api.browser(t)
	dead := func(ip string, times int) {
		t.Helper()
		for range times {
			wantDeadLink(t, b.changePassword(deadToken, newSecret, "X-Forwarded-For", ip))
		}
	}

	dead(attackerIP, 9)
	// Neither a short password nor another website counts.
	for range 3 {
		wrongFields(t, b.changePassword(code, "curta", "X-Forwarded-For", attackerIP))
		wantProblem(t, b.changePassword(deadToken, newSecret, "X-Forwarded-For", attackerIP, "Origin", "https://evil.test"),
			http.StatusForbidden, "origem_recusada")
	}
	wrongFields(t, b.changePassword(code, "curta", "X-Forwarded-For", attackerIP))
	dead(attackerIP, 1)

	wantBlocked(t, b.changePassword(code, newSecret, "X-Forwarded-For", attackerIP))
	wantBlocked(t, b.send(http.MethodPost, passwordPath, "not json", "X-Forwarded-For", attackerIP))
	if response := b.checkFrom(attackerIP, deadToken); response.StatusCode != http.StatusGone {
		t.Errorf("the invite route answered %d, want its own count", response.StatusCode)
	}
	b.refuse(otherIP, 10)
	if response := b.changePassword(code, newSecret, "X-Forwarded-For", otherIP); response.StatusCode != http.StatusNoContent {
		t.Errorf("the address blocked for invites answered %d here", response.StatusCode)
	}
}

func TestCodeThatDiesWhileThePasswordIsHashedCounts(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)
	api.login.WrapHash(func(hash func(string) string) func(string) string {
		return func(password string) string {
			if _, err := api.pool.Exec(t.Context(), `DELETE FROM password_reset`); err != nil {
				t.Error(err)
			}
			return hash(password)
		}
	})
	b := api.browser(t)
	for range 9 {
		wantDeadLink(t, b.changePassword(deadToken, newSecret, "X-Forwarded-For", attackerIP))
	}

	wantDeadLink(t, b.changePassword(code, newSecret, "X-Forwarded-For", attackerIP))

	wantBlocked(t, b.changePassword(deadToken, newSecret, "X-Forwarded-For", attackerIP))
}

// C22: the owner who forgot the password gets back in with a code that only who runs the server can set.
func TestEmergencyCodeChangesOnlyThePasswordOfTheOwner(t *testing.T) {
	api := newAPI(t, withOwner, withEmergencyCode(emergencyCode))
	owner := api.ownerBrowser(t)
	ana := api.guestBrowser(t, blockedAna)
	anaHash := api.passwordHash(t, blockedAna)
	anaSessions := api.text(t, `SELECT string_agg(session::text, ' ') FROM session JOIN account ON account.id = session.account_id WHERE NOT owner`)
	// The route never gives the owner a link, but one must not outlive the password if it ever exists.
	api.exec(t, `INSERT INTO password_reset (account_id, token_hash, expires_at)
		SELECT id, '\x01', now() + interval '1 hour' FROM account WHERE owner`)

	short := wrongFields(t, api.change(t, emergencyCode, "curta"))
	if _, found := short["senha"]; !found {
		t.Errorf("a short password named %v", short)
	}
	api.mustChange(t, emergencyCode, newSecret)

	wantProblem(t, owner.do(http.MethodGet, accountPath), http.StatusUnauthorized, "sem_sessao")
	api.wantPassword(t, ownerEmail, newSecret, goodSecret)
	ana.wantStatus(http.StatusOK, http.MethodGet, accountPath)
	if after := api.passwordHash(t, blockedAna); after != anaHash {
		t.Error("the password of the guest changed")
	}
	if after := api.text(t, `SELECT string_agg(session::text, ' ') FROM session JOIN account ON account.id = session.account_id WHERE NOT owner`); after != anaSessions {
		t.Errorf("the sessions of the guest changed: %s", after)
	}
	if left := api.count(t, "password_reset"); left != 0 {
		t.Errorf("%d links of the owner stayed", left)
	}
}

func TestEmergencyCodeWorksOnceEvenAfterARestart(t *testing.T) {
	api := newAPI(t, withOwner, withEmergencyCode(emergencyCode))
	api.ownerBrowser(t)
	api.mustChange(t, emergencyCode, newSecret)

	wantDeadLink(t, api.change(t, emergencyCode, "outra-senha-de-teste"))
	restarted := api.restarted(t, withEmergencyCode(emergencyCode))
	wantDeadLink(t, restarted.change(t, emergencyCode, "outra-senha-de-teste"))
	api.wantPassword(t, ownerEmail, newSecret, "outra-senha-de-teste")

	restarted = api.restarted(t, withEmergencyCode(nextEmergency))
	wantDeadLink(t, restarted.change(t, emergencyCode, "outra-senha-de-teste"))
	restarted.mustChange(t, nextEmergency, "outra-senha-de-teste")
	api.wantPassword(t, ownerEmail, "outra-senha-de-teste", newSecret)
}

func TestOneEmergencyCodeUsedTwiceAtOnceChangesThePasswordOnce(t *testing.T) {
	api := newAPI(t, withOwner, withEmergencyCode(emergencyCode))
	api.ownerBrowser(t)

	changeTwiceAtOnce(t, api, emergencyCode, ownerEmail)
}

// Without the variable the way does not exist, and the first access code never changes a password.
func TestNoOtherCodeChangesThePasswordOfTheOwner(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	before := api.passwordHash(t, ownerEmail)

	for _, code := range []string{emergencyCode, ownerCode, ""} {
		wantDeadLink(t, api.change(t, code, newSecret))
	}

	if after := api.passwordHash(t, ownerEmail); after != before {
		t.Error("the password changed")
	}
	owner.wantStatus(http.StatusOK, http.MethodGet, accountPath)
}

// The code resets a password, it does not create the owner.
func TestEmergencyCodeWithoutAnOwnerOpensNothing(t *testing.T) {
	api := newAPI(t, withEmergencyCode(emergencyCode))
	api.guestBrowser(t, blockedAna)
	before := api.passwordHash(t, blockedAna)

	wantDeadLink(t, api.change(t, emergencyCode, newSecret))

	if after := api.passwordHash(t, blockedAna); after != before {
		t.Error("the password of a guest changed")
	}
	if accounts := api.count(t, "account"); accounts != 1 {
		t.Errorf("%d accounts, want 1", accounts)
	}
}

func TestLogsNeverHoldPasswordLinksCodesOrPasswords(t *testing.T) {
	api := newAPI(t, withOwner, withEmergencyCode(emergencyCode))
	if started := api.logs.String(); !strings.Contains(started, `"level":"WARN"`) || !strings.Contains(started, "código de emergência") {
		t.Errorf("no warning at startup that the emergency code is on: %s", started)
	}
	owner := api.ownerBrowser(t)
	api.guestBrowser(t, blockedAna)
	id := api.accountID(t, blockedAna)
	ownerID := api.text(t, `SELECT id::text FROM account WHERE owner`)

	first := owner.mustReset(id)
	generated := api.logs.String()
	if !strings.Contains(generated, ownerID) || !strings.Contains(generated, id) {
		t.Error("the logs do not tell who made a link for whom")
	}
	second := owner.mustReset(id)
	wantDeadLink(t, api.change(t, first, newSecret))
	wrongFields(t, api.change(t, second, "curta12"))
	api.mustChange(t, second, newSecret)
	used := len(api.logs.String())
	api.mustChange(t, emergencyCode, "outra-senha-de-teste")
	if warned := api.logs.String()[used:]; !strings.Contains(warned, `"level":"WARN"`) ||
		!strings.Contains(warned, "trocada com o código de emergência") || !strings.Contains(warned, ownerID) {
		t.Errorf("no warning that says which account the emergency code changed: %s", warned)
	}
	wantDeadLink(t, api.change(t, emergencyCode, newSecret))

	logs := api.logs.String()
	for _, secret := range []string{
		first, second, "#nova-senha", emergencyCode, goodSecret, newSecret, "outra-senha-de-teste",
		blockedAna, ownerEmail, owner.cookie("fa_sessao"),
	} {
		if secret == "" || strings.Contains(logs, secret) {
			t.Errorf("the logs hold %q", secret)
		}
	}
}

func TestLogsOfAFailingDatabaseHoldNoSecret(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	api.guestBrowser(t, blockedAna)
	id := api.accountID(t, blockedAna)
	code := owner.mustReset(id)

	// The database refuses the new rows, and says so with the row in its details.
	api.exec(t, `ALTER TABLE account ADD CONSTRAINT broken CHECK (false) NOT VALID`)
	wantProblem(t, api.change(t, code, newSecret), http.StatusInternalServerError, "erro_interno")
	api.exec(t, `ALTER TABLE password_reset ADD CONSTRAINT broken CHECK (false) NOT VALID`)
	wantProblem(t, owner.generateReset(id), http.StatusInternalServerError, "erro_interno")

	logs := api.logs.String()
	if !strings.Contains(logs, "o pedido falhou") {
		t.Error("the logs do not tell that a request failed")
	}
	for _, secret := range []string{code, "#nova-senha", newSecret, blockedAna, ownerEmail, owner.cookie("fa_sessao")} {
		if secret == "" || strings.Contains(logs, secret) {
			t.Errorf("the logs hold %q", secret)
		}
	}
}

// An expired link, a blocked person's link and a spent emergency code say the same as an invented one, even
// with a password that would be refused: the answer about the password never tells which codes existed.
func TestDeadCodeIsRefusedBeforeThePasswordIsLookedAt(t *testing.T) {
	api := newAPI(t, withOwner, withEmergencyCode(emergencyCode))
	owner := api.ownerBrowser(t)
	api.guestBrowser(t, blockedAna)
	id := api.accountID(t, blockedAna)

	expired := owner.mustReset(id)
	api.exec(t, `UPDATE password_reset SET expires_at = now() - interval '1 second'`)
	wantDeadLink(t, api.change(t, expired, "curta"))

	marked := owner.mustReset(id)
	api.exec(t, `UPDATE account SET blocked_at = now() WHERE id = $1`, id)
	wantDeadLink(t, api.change(t, marked, "curta"))

	api.mustChange(t, emergencyCode, newSecret)
	wantDeadLink(t, api.change(t, emergencyCode, "curta"))
}

// Blocking erases the link, but the write does not count on it: an account marked as blocked while the new
// password is hashed keeps the old one, even with the row of the link still there.
func TestBlockMarkWhileThePasswordIsHashedChangesNothing(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)
	before := api.passwordHash(t, blockedAna)
	api.login.WrapHash(func(hash func(string) string) func(string) string {
		return func(password string) string {
			if _, err := api.pool.Exec(t.Context(), `UPDATE account SET blocked_at = now() WHERE id = $1`, id); err != nil {
				t.Error(err)
			}
			return hash(password)
		}
	})

	wantDeadLink(t, api.change(t, code, newSecret))

	if after := api.passwordHash(t, blockedAna); after != before {
		t.Error("the password of a blocked account changed")
	}
}

// The request carries a code and a password, so no answer of this route may be kept by a browser or a proxy.
func TestAnswersOfThePasswordChangeAreNeverCached(t *testing.T) {
	api, owner, _, id := ownerAndGuest(t)
	code := owner.mustReset(id)

	for _, c := range []struct {
		code, password string
		status         int
	}{
		{code, "curta", http.StatusUnprocessableEntity},
		{code, newSecret, http.StatusNoContent},
		{code, newSecret, http.StatusGone},
	} {
		response := api.change(t, c.code, c.password)
		if got := response.Header.Get("Cache-Control"); response.StatusCode != c.status || got != "no-store" {
			t.Errorf("got %d with Cache-Control %q, want %d with no-store", response.StatusCode, got, c.status)
		}
	}
}
