package auth_test

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/lucasmarujo/FastApply/backend/internal/auth"
)

const (
	guestsPath  = "/v1/guests"
	invitesPath = "/v1/invites"
)

// The portal is not where the test API answers, so a link built from the request would not start with it.
func withPortal(cfg *auth.Config) {
	cfg.PortalURL = &url.URL{Scheme: "https", Host: "portal.exemplo"}
}

// ownerBrowser creates the first account of an API started with withOwner.
func (a *testAPI) ownerBrowser(t *testing.T) *browser {
	t.Helper()
	b := a.browser(t)
	b.mustCreate(ownerCode, goodSecret)
	return b
}

// guestBrowser creates an account from an invite, which never makes an owner.
func (a *testAPI) guestBrowser(t *testing.T, email string) *browser {
	t.Helper()
	token := "invite-of-" + email
	a.invite(t, email, token, time.Hour)
	b := a.browser(t)
	b.mustCreate(token, goodSecret)
	return b
}

type pendingInvite struct {
	ID        string    `json:"id"`
	Email     string    `json:"email"`
	CreatedAt time.Time `json:"criado_em"`
	ExpiresAt time.Time `json:"expira_em"`
	Link      string    `json:"link"`
}

type guestList struct {
	People []struct {
		ID        string    `json:"id"`
		Email     string    `json:"email"`
		Owner     bool      `json:"dono"`
		CreatedAt time.Time `json:"criada_em"`
	} `json:"pessoas"`
	Invites []pendingInvite `json:"convites"`
}

func (b *browser) generate(email string) *http.Response {
	b.t.Helper()
	return b.send(http.MethodPost, invitesPath, object(b.t, map[string]any{"email": email}))
}

// mustGenerate also gives the code that the link carries.
func (b *browser) mustGenerate(email string) (pendingInvite, string) {
	b.t.Helper()
	response := b.generate(email)
	if response.StatusCode != http.StatusCreated {
		b.t.Fatalf("generating the invite answered %d", response.StatusCode)
	}
	created := decode[pendingInvite](b.t, response)
	_, token, found := strings.Cut(created.Link, "/#convite/")
	if !found || token == "" {
		b.t.Fatalf("the link carries no code: %q", created.Link)
	}
	return created, token
}

func (b *browser) cancel(id string) *http.Response {
	b.t.Helper()
	return b.do(http.MethodDelete, invitesPath+"/"+id)
}

var addresses atomic.Int64

// newAddress keeps the dead links that a test tries from adding up to a block of one address.
func newAddress() string {
	n := addresses.Add(1)
	return fmt.Sprintf("10.9.%d.%d", n/250, n%250+1)
}

// linkStatus is what /v1/invites/check says about a code: 200 while it works, 410 once it is dead.
func (a *testAPI) linkStatus(t *testing.T, token string) int {
	t.Helper()
	return a.browser(t).send(http.MethodPost, checkPath, object(t, map[string]any{"convite": token}),
		"X-Forwarded-For", newAddress()).StatusCode
}

// invitesAsSaved is every column of every invite, to prove that a refused request changed nothing.
func (a *testAPI) invitesAsSaved(t *testing.T) string {
	t.Helper()
	return a.text(t, `SELECT COALESCE(string_agg(invite::text, ' ' ORDER BY email), '') FROM invite`)
}

// hold runs the statement in a transaction that stays open until the returned function is called.
func (a *testAPI) hold(t *testing.T, statement string) (release func()) {
	t.Helper()
	tx, err := a.pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(t.Context()) })
	if _, err := tx.Exec(t.Context(), statement); err != nil {
		t.Fatal(err)
	}
	return func() {
		if err := tx.Rollback(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
}

// waitForLocks returns once that many requests are stopped at a lock of this test's database.
func (a *testAPI) waitForLocks(t *testing.T, want int) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for waiting := 0; waiting < want; time.Sleep(10 * time.Millisecond) {
		err := a.pool.QueryRow(t.Context(), `SELECT count(*) FROM pg_stat_activity
			WHERE datname = current_database() AND wait_event_type = 'Lock'`).Scan(&waiting)
		if err != nil {
			t.Fatal(err)
		}
		if time.Now().After(deadline) {
			t.Fatalf("only %d requests are waiting, want %d", waiting, want)
		}
	}
}

// Only the owner decides who gets in, so everybody else is refused before what they sent is even read.
func TestOnlyTheOwnerUsesTheInviteRoutes(t *testing.T) {
	api := newAPI(t, withOwner)
	api.ownerBrowser(t)
	guest := api.guestBrowser(t, "lia@exemplo.com")
	api.invite(t, "ana@exemplo.com", inviteToken, time.Hour)
	id := api.text(t, `SELECT id::text FROM invite`)
	person := api.accountID(t, "lia@exemplo.com")
	before := api.invitesAsSaved(t)

	for _, call := range []struct{ method, path, body string }{
		{http.MethodGet, guestsPath, ""},
		{http.MethodPost, invitesPath, `{"email":"bia@exemplo.com"}`},
		{http.MethodPost, invitesPath, `{"email":"ana@exemplo.com"}`},
		{http.MethodPost, invitesPath, "not json"},
		{http.MethodPost, invitesPath, `{"email":"` + strings.Repeat("a", 128<<10) + `"}`},
		{http.MethodDelete, invitesPath + "/" + id, ""},
		{http.MethodDelete, invitesPath + "/not-an-id", ""},
		{http.MethodPut, blockPath(person), ""},
		{http.MethodDelete, blockPath(person), ""},
		{http.MethodPut, blockPath("not-an-id"), ""},
	} {
		response := guest.send(call.method, call.path, call.body)
		if response.Header.Get("Cache-Control") != "no-store" {
			t.Errorf("%s %s came with Cache-Control %q", call.method, call.path, response.Header.Get("Cache-Control"))
		}
		wantProblem(t, response, http.StatusForbidden, "so_dono")
		wantProblem(t, api.browser(t).send(call.method, call.path, call.body), http.StatusUnauthorized, "sem_sessao")
	}
	if after := api.invitesAsSaved(t); after != before {
		t.Errorf("a refused request changed the invites: %s became %s", before, after)
	}
	if marked := api.count(t, "account WHERE blocked_at IS NOT NULL"); marked != 0 {
		t.Errorf("a refused request blocked %d accounts", marked)
	}
}

func TestOwnerInviteLinkCreatesAGuestAccount(t *testing.T) {
	api := newAPI(t, withOwner, withPortal)
	owner := api.ownerBrowser(t)

	response := owner.send(http.MethodPost, invitesPath, `{"email":" Ana@Exemplo.com "}`, "X-Forwarded-Host", "evil.test")
	if response.StatusCode != http.StatusCreated || response.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("got %d with Cache-Control %q", response.StatusCode, response.Header.Get("Cache-Control"))
	}
	created := decode[pendingInvite](t, response)
	if created.Email != "ana@exemplo.com" {
		t.Errorf("the invite is for %q", created.Email)
	}
	// 32 random bytes are 43 characters.
	token, found := strings.CutPrefix(created.Link, "https://portal.exemplo/#convite/")
	if !found || len(token) != 43 {
		t.Fatalf("unexpected link: %q", created.Link)
	}
	if lifetime := created.ExpiresAt.Sub(created.CreatedAt); lifetime != 24*time.Hour {
		t.Errorf("the invite lasts %v", lifetime)
	}
	if left := time.Until(created.ExpiresAt); left > 24*time.Hour+time.Minute || left < 24*time.Hour-time.Minute {
		t.Errorf("the invite ends in %v", left)
	}

	if saved := api.invitesAsSaved(t); strings.Contains(saved, token) {
		t.Errorf("the database holds the code: %s", saved)
	}
	hash := sha256.Sum256([]byte(token))
	if saved := api.text(t, `SELECT encode(token_hash, 'hex') FROM invite`); saved != hex.EncodeToString(hash[:]) {
		t.Errorf("saved %s, not the hash of the code", saved)
	}

	if status := api.linkStatus(t, token); status != http.StatusOK {
		t.Fatalf("checking the link answered %d", status)
	}
	api.browser(t).mustCreate(token, goodSecret)
	if owner := api.text(t, `SELECT owner::text FROM account WHERE email = 'ana@exemplo.com'`); owner != "false" {
		t.Error("an invited person became the owner")
	}
}

// Generating again is also how a lost link is replaced, so the old one must die.
func TestANewInviteReplacesTheOneForTheSameEmail(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	first, oldToken := owner.mustGenerate("ana@exemplo.com")

	second, newToken := owner.mustGenerate(" ANA@exemplo.com ")

	// A new id, so that cancelling from an old screen cannot kill the new invite.
	if first.ID == second.ID {
		t.Error("the replacement kept the id")
	}
	if status := api.linkStatus(t, oldToken); status != http.StatusGone {
		t.Errorf("the old link answered %d", status)
	}
	if status := api.linkStatus(t, newToken); status != http.StatusOK {
		t.Errorf("the new link answered %d", status)
	}
	if total := api.count(t, "invite"); total != 1 {
		t.Errorf("%d invites, want 1", total)
	}
}

// Replacing does not inherit what was left of the old invite: the new link gets its whole day, and counts as new.
func TestAReplacedInviteStartsItsDayAgain(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	owner.mustGenerate("ana@exemplo.com")
	// The first invite is 23 hours old, with one hour left.
	api.exec(t, `UPDATE invite SET created_at = created_at - interval '23 hours', expires_at = expires_at - interval '23 hours'`)

	created, _ := owner.mustGenerate("ana@exemplo.com")

	if lifetime := created.ExpiresAt.Sub(created.CreatedAt); lifetime != 24*time.Hour {
		t.Errorf("the replacement lasts %v", lifetime)
	}
	if left := time.Until(created.ExpiresAt); left < 24*time.Hour-time.Minute {
		t.Errorf("the replacement ends in %v", left)
	}
}

func TestSimultaneousInvitesForOneEmailLeaveOneWorkingLink(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	for range 5 {
		start := make(chan struct{})
		tokens := make(chan string, 8)
		for range cap(tokens) {
			go func() {
				<-start
				_, token := owner.mustGenerate("ana@exemplo.com")
				tokens <- token
			}()
		}
		close(start)
		// All of them first: a link can only be judged once no other request is left to replace it.
		var answered []string
		for range cap(tokens) {
			answered = append(answered, receive(t, tokens))
		}

		working := 0
		for _, token := range answered {
			switch status := api.linkStatus(t, token); status {
			case http.StatusOK:
				working++
			case http.StatusGone:
			default:
				t.Errorf("a link answered %d", status)
			}
		}
		if total := api.count(t, "invite"); total != 1 || working != 1 {
			t.Fatalf("%d invites and %d working links, want one of each", total, working)
		}
	}
}

func TestEmailWithAnAccountGetsNoInvite(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	api.guestBrowser(t, "lia@exemplo.com")
	refused := func(email string) {
		t.Helper()
		response := owner.generate(email)
		body, err := io.ReadAll(response.Body)
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != http.StatusConflict || !strings.Contains(string(body), `"codigo":"conflito"`) ||
			!strings.Contains(string(body), "Este e-mail já tem conta. Nenhum convite foi gerado.") {
			t.Errorf("%q got %d %s", email, response.StatusCode, body)
		}
		if strings.Contains(string(body), "#convite") {
			t.Errorf("%q got a link: %s", email, body)
		}
	}

	for _, email := range []string{"lia@exemplo.com", " LIA@Exemplo.com ", "dona@exemplo.com"} {
		refused(email)
	}
	if total := api.count(t, "invite"); total != 0 {
		t.Errorf("%d invites were saved", total)
	}

	// The refusal undoes only what it did itself: an invite that was already there stays as it was.
	api.invite(t, "lia@exemplo.com", inviteToken, time.Hour)
	before := api.invitesAsSaved(t)
	refused("lia@exemplo.com")
	if after := api.invitesAsSaved(t); after != before {
		t.Errorf("%s became %s", before, after)
	}
}

func TestInviteNeedsAValidEmail(t *testing.T) {
	const (
		missing = "Escreva o e-mail da pessoa."
		invalid = "Este e-mail não é válido."
	)
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	// 254 bytes is the longest an email can be.
	longest := strings.Repeat("a", 254-len("@exemplo.com")) + "@exemplo.com"

	for _, test := range []struct{ body, message string }{
		{`{}`, missing},
		{`null`, missing},
		{`{"email":null}`, missing},
		{`{"email":5}`, missing},
		{`{"email":""}`, missing},
		{`{"email":"   "}`, missing},
		{`{"email":"ana"}`, invalid},
		{`{"email":"ana@"}`, invalid},
		{`{"email":"Ana <ana@exemplo.com>"}`, invalid},
		{`{"email":"<ana@exemplo.com>"}`, invalid},
		{`{"email":"ana@exemplo.com, bia@exemplo.com"}`, invalid},
		{`{"email":"ana\u0000@exemplo.com"}`, invalid},
		{`{"email":"a` + longest + `"}`, invalid},
		// Invisible or lookalike: the owner would read one address and invite another.
		{`{"email":"ana\u200b@exemplo.com"}`, invalid},   // zero width space
		{`{"email":"an\u00ada@exemplo.com"}`, invalid},   // soft hyphen
		{`{"email":"\u0430na@exemplo.com"}`, invalid},    // Cyrillic "а"
		{`{"email":"ana@exempl\u043e.com"}`, invalid},    // Cyrillic "о" in the domain
		{`{"email":"\u212aarina@exemplo.com"}`, invalid}, // Kelvin sign, which lowercases to a plain "k"
		{`{"email":"an\u00e1@exemplo.com"}`, invalid},    // accented letter
		{`{"email":"ana\u00a0silva@exemplo.com"}`, invalid},
		{`{"email":"ana@exemplo.com\u00a0"}`, invalid},
		{`{"email":"\u00a0ana@exemplo.com"}`, invalid},
		{`{"email":"ana\u0007@exemplo.com"}`, invalid},
		{`{"email":"ana\u007f@exemplo.com"}`, invalid},
	} {
		named := wrongFields(t, owner.send(http.MethodPost, invitesPath, test.body))
		if len(named) != 1 || named["email"] != test.message {
			t.Errorf("%.60s named %v, want %q", test.body, named, test.message)
		}
	}
	for _, body := range []string{"", "not json", `["ana@exemplo.com"]`} {
		wantProblem(t, owner.send(http.MethodPost, invitesPath, body), http.StatusBadRequest, "dados_invalidos")
	}
	wantProblem(t, owner.send(http.MethodPost, invitesPath, `{"email":"`+strings.Repeat("a", 128<<10)+`"}`),
		http.StatusRequestEntityTooLarge, "pedido_grande")
	if total := api.count(t, "invite"); total != 0 {
		t.Errorf("%d invites were saved", total)
	}

	owner.mustGenerate(longest)
	// Common spaces at the ends are what a phone keyboard or a copy adds.
	if invite, _ := owner.mustGenerate(" \t Ana.Silva+vagas@Exemplo.com \r\n"); invite.Email != "ana.silva+vagas@exemplo.com" {
		t.Errorf("saved %q", invite.Email)
	}
}

// The person accepts the old link at the very moment the owner generates another: the acceptance saves first.
func TestInviteGeneratedWhileTheOldOneIsAcceptedIsNotKept(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	api.invite(t, "ana@exemplo.com", inviteToken, time.Hour)
	// The session is the last thing an acceptance saves, so this stops it with the invite spent and nothing committed.
	release := api.hold(t, `LOCK TABLE session IN SHARE MODE`)

	guest := api.browser(t)
	accepted := make(chan int, 1)
	go func() { accepted <- guest.create(inviteToken, goodSecret).StatusCode }()
	api.waitForLocks(t, 1)
	generated := make(chan *http.Response, 1)
	go func() { generated <- owner.generate("ana@exemplo.com") }()
	api.waitForLocks(t, 2)
	release()

	if status := receive(t, accepted); status != http.StatusCreated {
		t.Errorf("accepting answered %d", status)
	}
	wantProblem(t, receive(t, generated), http.StatusConflict, "conflito")
	if total := api.count(t, "invite"); total != 0 {
		t.Errorf("an invite stayed for someone who already has an account: %d", total)
	}
}

// The same moment, with the new invite saving first: the old link is already dead for the acceptance.
func TestOldLinkAcceptedWhileANewOneIsGeneratedCreatesNothing(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	api.invite(t, "ana@exemplo.com", inviteToken, time.Hour)
	// The trigger stops the generation after it replaced the invite and before it commits.
	api.exec(t, `CREATE FUNCTION wait_for_the_test() RETURNS trigger LANGUAGE plpgsql AS
		$$ BEGIN PERFORM pg_advisory_xact_lock(7); RETURN NEW; END $$`)
	api.exec(t, `CREATE TRIGGER hold AFTER INSERT OR UPDATE ON invite FOR EACH ROW EXECUTE FUNCTION wait_for_the_test()`)
	release := api.hold(t, `SELECT pg_advisory_xact_lock(7)`)

	generated := make(chan int, 1)
	go func() { generated <- owner.generate("ana@exemplo.com").StatusCode }()
	api.waitForLocks(t, 1)
	guest := api.browser(t)
	accepted := make(chan int, 1)
	go func() { accepted <- guest.create(inviteToken, goodSecret).StatusCode }()
	api.waitForLocks(t, 2)
	release()

	if status := receive(t, generated); status != http.StatusCreated {
		t.Errorf("generating answered %d", status)
	}
	if status := receive(t, accepted); status != http.StatusGone {
		t.Errorf("accepting the old link answered %d", status)
	}
	if total := api.count(t, "account WHERE email = 'ana@exemplo.com'"); total != 0 {
		t.Errorf("the replaced link created an account")
	}
}

func TestAcceptingAndGeneratingTogetherNeverLeaveAnAccountAndAnInvite(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	for round := range 8 {
		email := fmt.Sprintf("ana%d@exemplo.com", round)
		token := "invite-of-" + email
		api.invite(t, email, token, time.Hour)
		guest := api.browser(t)
		body, address := object(t, map[string]any{"convite": token, "senha": goodSecret}), newAddress()

		start := make(chan struct{})
		accepted, generated := make(chan int, 1), make(chan int, 1)
		go func() {
			<-start
			accepted <- guest.send(http.MethodPost, accountsPath, body, "X-Forwarded-For", address).StatusCode
		}()
		go func() {
			<-start
			generated <- owner.generate(email).StatusCode
		}()
		close(start)

		got := [2]int{receive(t, accepted), receive(t, generated)}
		if got != [2]int{http.StatusCreated, http.StatusConflict} && got != [2]int{http.StatusGone, http.StatusCreated} {
			t.Errorf("accepting and generating answered %v", got)
		}
		accounts := api.count(t, "account WHERE email = '"+email+"'")
		invites := api.count(t, "invite WHERE email = '"+email+"'")
		if accounts+invites != 1 {
			t.Errorf("%s has %d accounts and %d invites", email, accounts, invites)
		}
	}
}

// The email of someone who never accepted is not kept after the invite ends.
func TestGeneratingDeletesExpiredInvites(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	api.invite(t, "velho@exemplo.com", "expired-token", -time.Second)
	api.invite(t, "vivo@exemplo.com", "live-token", time.Hour)

	owner.mustGenerate("ana@exemplo.com")

	if emails := api.text(t, `SELECT string_agg(email, ' ' ORDER BY email) FROM invite`); emails != "ana@exemplo.com vivo@exemplo.com" {
		t.Errorf("invites left for %q", emails)
	}

	// The cleanup is not part of the new invite, so a refused request does it too.
	api.invite(t, "velho@exemplo.com", "expired-token", -time.Second)
	wantProblem(t, owner.generate("dona@exemplo.com"), http.StatusConflict, "conflito")
	if total := api.count(t, "invite WHERE email = 'velho@exemplo.com'"); total != 0 {
		t.Error("the expired invite stayed")
	}
}

func TestGuestListShowsWhoIsInAndWhatIsPending(t *testing.T) {
	api := newAPI(t, withOwner)
	// A guest older than the owner proves that the owner comes first anyway.
	api.guestBrowser(t, "lia@exemplo.com")
	owner := api.ownerBrowser(t)

	response := owner.wantStatus(http.StatusOK, http.MethodGet, guestsPath)
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	if response.Header.Get("Cache-Control") != "no-store" || !strings.Contains(string(body), `"convites":[]`) {
		t.Errorf("got %q with Cache-Control %q", body, response.Header.Get("Cache-Control"))
	}

	api.guestBrowser(t, "bia@exemplo.com")
	// Saved after lia, but older: the order is the date's, not the arrival's.
	api.exec(t, `UPDATE account SET created_at = now() - interval '1 day' WHERE email = 'bia@exemplo.com'`)
	api.invite(t, "novo@exemplo.com", "newest-token", time.Hour)
	api.invite(t, "velho@exemplo.com", "oldest-token", time.Hour)
	api.exec(t, `UPDATE invite SET created_at = now() - interval '2 hours' WHERE email = 'velho@exemplo.com'`)
	api.invite(t, "vencido@exemplo.com", "expired-token", -time.Second)
	created, token := owner.mustGenerate("ana@exemplo.com")
	api.exec(t, `UPDATE invite SET created_at = created_at - interval '1 hour' WHERE email = 'ana@exemplo.com'`)
	api.invite(t, "vencido@exemplo.com", "expired-token", -time.Second)

	response = owner.wantStatus(http.StatusOK, http.MethodGet, guestsPath)
	body, err = io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	secrets := []string{`"link"`, "#convite"}
	for _, code := range []string{token, "newest-token", "oldest-token"} {
		hash := sha256.Sum256([]byte(code))
		secrets = append(secrets, code, hex.EncodeToString(hash[:]),
			base64.StdEncoding.EncodeToString(hash[:]), base64.RawURLEncoding.EncodeToString(hash[:]))
	}
	for _, secret := range secrets {
		if strings.Contains(string(body), secret) {
			t.Errorf("the list holds %q", secret)
		}
	}

	list := decode[guestList](t, owner.wantStatus(http.StatusOK, http.MethodGet, guestsPath))
	var people []string
	for _, person := range list.People {
		people = append(people, fmt.Sprintf("%s %t", person.Email, person.Owner))
		if person.ID != api.text(t, `SELECT id::text FROM account WHERE email = '`+person.Email+`'`) || person.CreatedAt.IsZero() {
			t.Errorf("unexpected person: %+v", person)
		}
	}
	if got, want := strings.Join(people, ", "), "dona@exemplo.com true, bia@exemplo.com false, lia@exemplo.com false"; got != want {
		t.Errorf("people are %q, want %q", got, want)
	}

	var invited []string
	for _, invite := range list.Invites {
		invited = append(invited, invite.Email)
	}
	if got, want := strings.Join(invited, ", "), "novo@exemplo.com, ana@exemplo.com, velho@exemplo.com"; got != want {
		t.Fatalf("invites are %q, want %q", got, want)
	}
	if listed := list.Invites[1]; listed.ID != created.ID || !listed.ExpiresAt.Equal(created.ExpiresAt) ||
		!listed.CreatedAt.Equal(created.CreatedAt.Add(-time.Hour)) {
		t.Errorf("listed %+v, created %+v", listed, created)
	}
}

func TestCancelledInviteStopsWorking(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	ana, anaToken := owner.mustGenerate("ana@exemplo.com")
	_, biaToken := owner.mustGenerate("bia@exemplo.com")

	response := owner.cancel(ana.ID)
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != http.StatusNoContent || len(body) != 0 || response.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("got %d %q with Cache-Control %q", response.StatusCode, body, response.Header.Get("Cache-Control"))
	}

	if status := api.linkStatus(t, anaToken); status != http.StatusGone {
		t.Errorf("the cancelled link answered %d", status)
	}
	if status := api.linkStatus(t, biaToken); status != http.StatusOK {
		t.Errorf("the other link answered %d", status)
	}
}

// One answer for every invite that is no longer pending, so the screen only has to fetch the list again.
func TestCancellingWhatIsNotPendingGetsOneAnswer(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	replaced, _ := owner.mustGenerate("ana@exemplo.com")
	current, currentToken := owner.mustGenerate("ana@exemplo.com")
	used, usedToken := owner.mustGenerate("bia@exemplo.com")
	api.browser(t).mustCreate(usedToken, goodSecret)
	cancelled, _ := owner.mustGenerate("lia@exemplo.com")
	if response := owner.cancel(cancelled.ID); response.StatusCode != http.StatusNoContent {
		t.Fatalf("cancelling answered %d", response.StatusCode)
	}
	api.invite(t, "velho@exemplo.com", "expired-token", -time.Second)
	expired := api.text(t, `SELECT id::text FROM invite WHERE email = 'velho@exemplo.com'`)
	before := api.invitesAsSaved(t)

	answers := map[string]bool{}
	for name, id := range map[string]string{
		"unknown":   "01a275da-ccea-77a1-a09b-000000000000",
		"malformed": "not-an-id",
		"replaced":  replaced.ID,
		"used":      used.ID,
		"cancelled": cancelled.ID,
		"expired":   expired,
	} {
		response := owner.cancel(id)
		body, err := io.ReadAll(response.Body)
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != http.StatusNotFound || !strings.Contains(string(body), `"codigo":"nao_encontrado"`) {
			t.Errorf("%s got %d %s", name, response.StatusCode, body)
		}
		answers[string(body)] = true
	}
	if len(answers) != 1 {
		t.Errorf("the refusals tell the cases apart: %v", answers)
	}
	if after := api.invitesAsSaved(t); after != before {
		t.Errorf("%s became %s", before, after)
	}
	if status := api.linkStatus(t, currentToken); status != http.StatusOK || current.ID == replaced.ID {
		t.Errorf("the old id reached the new invite: %d", status)
	}
}

func TestAnotherWebsiteCannotGenerateOrCancelInvites(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	ana, _ := owner.mustGenerate("ana@exemplo.com")
	api.guestBrowser(t, "lia@exemplo.com")
	api.guestBrowser(t, "bia@exemplo.com")
	lia, bia := api.accountID(t, "lia@exemplo.com"), api.accountID(t, "bia@exemplo.com")
	owner.mustBlock(bia)
	before := api.invitesAsSaved(t)

	for _, headers := range [][]string{
		{"Sec-Fetch-Site", "cross-site", "Origin", "https://evil.test"},
		{"Origin", "https://evil.test"},
	} {
		wantProblem(t, owner.send(http.MethodPost, invitesPath, `{"email":"eve@exemplo.com"}`, headers...),
			http.StatusForbidden, "origem_recusada")
		wantProblem(t, owner.do(http.MethodDelete, invitesPath+"/"+ana.ID, headers...), http.StatusForbidden, "origem_recusada")
		wantProblem(t, owner.do(http.MethodPut, blockPath(lia), headers...), http.StatusForbidden, "origem_recusada")
		wantProblem(t, owner.do(http.MethodDelete, blockPath(bia), headers...), http.StatusForbidden, "origem_recusada")
	}
	if blocked := api.text(t, `SELECT string_agg(email, ' ') FROM account WHERE blocked_at IS NOT NULL`); blocked != "bia@exemplo.com" {
		t.Errorf("another website changed who is blocked: %s", blocked)
	}
	if after := api.invitesAsSaved(t); after != before {
		t.Errorf("%s became %s", before, after)
	}
}

func TestLogsNeverHoldAnInviteLinkOrItsEmail(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	_, first := owner.mustGenerate("ana@exemplo.com")
	_, second := owner.mustGenerate("ana@exemplo.com")
	owner.generate("dona@exemplo.com")
	owner.generate("Ana <ana@exemplo.com>")
	owner.wantStatus(http.StatusOK, http.MethodGet, guestsPath)

	// The database refuses the new row, and says so with the row in its details.
	api.exec(t, `ALTER TABLE invite ADD CONSTRAINT broken CHECK (false) NOT VALID`)
	wantProblem(t, owner.generate("ana@exemplo.com"), http.StatusInternalServerError, "erro_interno")
	api.exec(t, `DROP TABLE invite`)
	wantProblem(t, owner.generate("ana@exemplo.com"), http.StatusInternalServerError, "erro_interno")
	wantProblem(t, owner.do(http.MethodGet, guestsPath), http.StatusInternalServerError, "erro_interno")
	wantProblem(t, owner.cancel("01a275da-ccea-77a1-a09b-000000000000"), http.StatusInternalServerError, "erro_interno")

	logs := api.logs.String()
	if !strings.Contains(logs, "o pedido falhou") {
		t.Error("the logs do not tell that a request failed")
	}
	for _, secret := range []string{first, second, "#convite", "ana@exemplo.com", "dona@exemplo.com", owner.cookie("fa_sessao")} {
		if secret == "" || strings.Contains(logs, secret) {
			t.Errorf("the logs hold %q", secret)
		}
	}
}
