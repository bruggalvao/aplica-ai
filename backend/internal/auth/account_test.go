package auth_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"

	"golang.org/x/crypto/argon2"

	"github.com/lucasmarujo/FastApply/backend/internal/auth"
)

const (
	checkPath    = "/v1/invites/check"
	accountsPath = "/v1/accounts"

	ownerCode   = "0123456789abcdef0123456789abcdef-OWNER_code"
	inviteToken = "invite-token-only-this-person-has"
	goodSecret  = "senha-boa-de-teste"
)

// The spaces and capitals prove the configured address is normalized before it is saved.
func withOwner(cfg *auth.Config) {
	cfg.OwnerEmail = " Dona@Exemplo.com "
	cfg.OwnerCode = ownerCode
}

// invite saves a pending invite the way the generation route will: only the hash of the token.
func (a *testAPI) invite(t *testing.T, email, token string, lifetime time.Duration) {
	t.Helper()
	hash := sha256.Sum256([]byte(token))
	a.exec(t, `INSERT INTO invite (email, token_hash, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))`,
		email, hash[:], lifetime.Seconds())
}

func object(t *testing.T, fields map[string]any) string {
	t.Helper()
	body, err := json.Marshal(fields)
	if err != nil {
		t.Fatal(err)
	}
	return string(body)
}

func (b *browser) check(invite string) *http.Response {
	b.t.Helper()
	return b.send(http.MethodPost, checkPath, object(b.t, map[string]any{"convite": invite}))
}

func (b *browser) create(invite, password string) *http.Response {
	b.t.Helper()
	return b.send(http.MethodPost, accountsPath, object(b.t, map[string]any{"convite": invite, "senha": password}))
}

func (b *browser) mustCreate(invite, password string) {
	b.t.Helper()
	if response := b.create(invite, password); response.StatusCode != http.StatusCreated {
		b.t.Fatalf("creating the account answered %d", response.StatusCode)
	}
}

type invitation struct {
	Email       string `json:"email"`
	FirstAccess bool   `json:"primeiro_acesso"`
}

type refusal struct {
	Code   string `json:"codigo"`
	Detail string `json:"detail"`
	Fields []struct {
		Name    string `json:"campo"`
		Message string `json:"mensagem"`
	} `json:"campos"`
}

// wrongFields answers which fields a 422 named, with what it said about each one.
func wrongFields(t *testing.T, response *http.Response) map[string]string {
	t.Helper()
	body := decode[refusal](t, response)
	if response.StatusCode != http.StatusUnprocessableEntity || body.Code != "validacao_falhou" {
		t.Fatalf("got %d %s, want 422 validacao_falhou", response.StatusCode, body.Code)
	}
	named := map[string]string{}
	for _, field := range body.Fields {
		named[field.Name] = field.Message
	}
	return named
}

func (a *testAPI) wantCounts(t *testing.T, accounts, sessions, invites int) {
	t.Helper()
	gotAccounts, gotSessions, gotInvites := a.count(t, "account"), a.count(t, "session"), a.count(t, "invite")
	if gotAccounts != accounts || gotSessions != sessions || gotInvites != invites {
		t.Errorf("%d accounts, %d sessions and %d invites, want %d, %d and %d",
			gotAccounts, gotSessions, gotInvites, accounts, sessions, invites)
	}
}

func (a *testAPI) text(t *testing.T, query string) string {
	t.Helper()
	var value string
	if err := a.pool.QueryRow(t.Context(), query).Scan(&value); err != nil {
		t.Fatal(err)
	}
	return value
}

// The person sees which email the invite is for before choosing a password, and looking does not spend it.
func TestInviteShowsItsEmailWithoutBeingSpent(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)

	for range 2 {
		response := b.check(inviteToken)
		if response.StatusCode != http.StatusOK || response.Header.Get("Cache-Control") != "no-store" {
			t.Fatalf("got %d with Cache-Control %q", response.StatusCode, response.Header.Get("Cache-Control"))
		}
		if got := decode[invitation](t, response); got != (invitation{Email: "ana@x.com"}) {
			t.Errorf("got %+v", got)
		}
	}
	api.wantCounts(t, 0, 0, 1)
}

func TestValidInviteCreatesTheAccountAndLogsIn(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)

	response := b.create(inviteToken, goodSecret)
	if response.StatusCode != http.StatusCreated || response.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("got %d with Cache-Control %q", response.StatusCode, response.Header.Get("Cache-Control"))
	}
	cookies := response.Cookies()
	if len(cookies) != 1 || cookies[0].Name != "fa_sessao" || !cookies[0].HttpOnly ||
		cookies[0].SameSite != http.SameSiteLaxMode || cookies[0].MaxAge != 30*24*60*60 {
		t.Errorf("unexpected cookies: %v", cookies)
	}
	created, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}

	// The portal can use the answer as it would use GET /v1/account, without asking again.
	seen, err := io.ReadAll(b.wantStatus(http.StatusOK, http.MethodGet, accountPath).Body)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(created, seen) {
		t.Errorf("creating answered %s, the account is %s", created, seen)
	}
	got := b.account()
	if got.Username != "ana@x.com" || got.Name != "ana@x.com" || got.AvatarURL != nil {
		t.Errorf("unexpected account: %+v", got)
	}
	api.wantCounts(t, 1, 1, 0)
	if owner := api.text(t, `SELECT owner::text FROM account`); owner != "false" {
		t.Errorf("an invited person became the owner")
	}
}

// Every dead link gets the same answer, so that nobody learns which invites existed.
func TestDeadOrInventedInviteCreatesNothing(t *testing.T) {
	cases := map[string]struct {
		prepare func(t *testing.T, api *testAPI) (sent string)
		// accounts that exist before the refused request
		accounts int
		invites  int
	}{
		"invented": {prepare: func(*testing.T, *testAPI) string { return "never-generated" }},
		"empty":    {prepare: func(*testing.T, *testAPI) string { return "" }},
		"expired": {invites: 1, prepare: func(t *testing.T, api *testAPI) string {
			api.invite(t, "ana@x.com", inviteToken, -time.Second)
			return inviteToken
		}},
		"used": {accounts: 1, prepare: func(t *testing.T, api *testAPI) string {
			api.invite(t, "ana@x.com", inviteToken, time.Hour)
			api.browser(t).mustCreate(inviteToken, goodSecret)
			return inviteToken
		}},
		"cancelled": {prepare: func(t *testing.T, api *testAPI) string {
			api.invite(t, "ana@x.com", inviteToken, time.Hour)
			api.exec(t, `DELETE FROM invite`)
			return inviteToken
		}},
		"replaced": {invites: 1, prepare: func(t *testing.T, api *testAPI) string {
			api.invite(t, "ana@x.com", inviteToken, time.Hour)
			newer := sha256.Sum256([]byte("the-newer-token"))
			api.exec(t, `UPDATE invite SET token_hash = $1`, newer[:])
			return inviteToken
		}},
	}
	answers := map[string]bool{}
	for name, test := range cases {
		t.Run(name, func(t *testing.T) {
			api := newAPI(t)
			sent := test.prepare(t, api)
			b := api.browser(t)
			for _, response := range []*http.Response{b.check(sent), b.create(sent, goodSecret)} {
				body, err := io.ReadAll(response.Body)
				if err != nil {
					t.Fatal(err)
				}
				if response.StatusCode != http.StatusGone || !strings.Contains(string(body), `"codigo":"convite_invalido"`) {
					t.Errorf("got %d %s", response.StatusCode, body)
				}
				if len(response.Cookies()) != 0 {
					t.Error("a refused invite set a cookie")
				}
				answers[string(body)] = true
			}
			api.wantCounts(t, test.accounts, test.accounts, test.invites)
		})
	}
	if len(answers) != 1 {
		t.Errorf("the refusals tell the cases apart: %v", answers)
	}
}

func TestMissingOrWrongTypedFieldIsNamed(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)
	for _, test := range []struct {
		path, body string
		want       []string
	}{
		{checkPath, `{}`, []string{"convite"}},
		{checkPath, `{"convite":5}`, []string{"convite"}},
		{checkPath, `null`, []string{"convite"}},
		{accountsPath, `{}`, []string{"convite", "senha"}},
		{accountsPath, `{"convite":"` + inviteToken + `","senha":12345678}`, []string{"senha"}},
		{accountsPath, `{"convite":null,"senha":"` + goodSecret + `"}`, []string{"convite"}},
	} {
		named := wrongFields(t, b.send(http.MethodPost, test.path, test.body))
		for _, field := range test.want {
			if named[field] == "" {
				t.Errorf("%s %s does not name %s: %v", test.path, test.body, field, named)
			}
		}
		if len(named) != len(test.want) {
			t.Errorf("%s %s named %v, want %v", test.path, test.body, named, test.want)
		}
	}
	for _, path := range []string{checkPath, accountsPath} {
		wantProblem(t, b.send(http.MethodPost, path, `["not an object"]`), http.StatusBadRequest, "dados_invalidos")
		wantProblem(t, b.send(http.MethodPost, path, `{"convite":"`+strings.Repeat("a", 128<<10)+`"}`), http.StatusRequestEntityTooLarge, "pedido_grande")
	}
	api.wantCounts(t, 0, 0, 1)
}

// Characters are counted as the person sees them, not as bytes, and a refused password does not spend the invite.
func TestPasswordNeedsBetweenEightAndTwoHundredFiftySixCharacters(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)
	for password, limit := range map[string]string{
		"":                       "8",
		"1234567":                "8",
		strings.Repeat("á", 7):   "8",
		strings.Repeat("a", 257): "256",
	} {
		named := wrongFields(t, b.create(inviteToken, password))
		if len(named) != 1 || !strings.Contains(named["senha"], limit) {
			t.Errorf("%d bytes: the message does not give the limit %s: %v", len(password), limit, named)
		}
	}
	api.wantCounts(t, 0, 0, 1)

	for i, password := range []string{"12345678", "maçã-pão", strings.Repeat("á", 256)} {
		token := "invite-" + strconv.Itoa(i)
		api.invite(t, token+"@x.com", token, time.Hour)
		api.browser(t).mustCreate(token, password)
	}
}

// matches recomputes the stored Argon2id hash, to check what the login of APAI-7 will rely on.
func matches(t *testing.T, stored, password string) bool {
	t.Helper()
	parts := strings.Split(stored, "$")
	if len(parts) != 6 || parts[1] != "argon2id" || parts[2] != "v=19" || parts[3] != "m=19456,t=2,p=1" {
		t.Fatalf("unexpected hash format: %q", stored)
	}
	salt, saltErr := base64.RawStdEncoding.DecodeString(parts[4])
	key, keyErr := base64.RawStdEncoding.DecodeString(parts[5])
	if saltErr != nil || keyErr != nil || len(salt) != 16 || len(key) != 32 {
		t.Fatalf("unexpected salt or key: %q", stored)
	}
	return bytes.Equal(key, argon2.IDKey([]byte(password), salt, 2, 19456, 1, 32))
}

func TestDatabaseHoldsNeitherThePasswordNorTheInvite(t *testing.T) {
	const typed = "  Senha Com Espaço  "
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	api.invite(t, "bia@x.com", "the-other-invite", time.Hour)
	b := api.browser(t)
	b.mustCreate(inviteToken, typed)
	token := b.cookie("fa_sessao")

	rows := api.text(t, `SELECT session::text || account::text FROM session JOIN account ON account.id = account_id`)
	for _, secret := range []string{typed, strings.TrimSpace(typed), inviteToken, token} {
		if strings.Contains(rows, secret) {
			t.Errorf("the database holds %q in the clear", secret)
		}
	}
	stored := api.text(t, `SELECT password_hash FROM account`)
	if !matches(t, stored, typed) {
		t.Error("the hash is not the one of the password as typed")
	}
	if matches(t, stored, strings.TrimSpace(typed)) || matches(t, stored, strings.ToLower(typed)) {
		t.Error("the password was changed before hashing")
	}

	// The same password for two people gives two hashes, because each one has its own salt.
	api.browser(t).mustCreate("the-other-invite", typed)
	if other := api.text(t, `SELECT password_hash FROM account WHERE email = 'bia@x.com'`); other == stored {
		t.Error("two accounts share a hash")
	}
}

func TestOwnerCodeCreatesTheFirstAccountWithTheConfiguredEmail(t *testing.T) {
	api := newAPI(t, withOwner)
	b := api.browser(t)
	response := b.check(ownerCode)
	if response.StatusCode != http.StatusOK {
		t.Fatalf("got %d", response.StatusCode)
	}
	if got := decode[invitation](t, response); got != (invitation{Email: "dona@exemplo.com", FirstAccess: true}) {
		t.Errorf("got %+v", got)
	}

	// An email sent by the browser is never taken.
	response = b.send(http.MethodPost, accountsPath,
		object(t, map[string]any{"convite": ownerCode, "senha": goodSecret, "email": "intruso@x.com"}))
	if response.StatusCode != http.StatusCreated {
		t.Fatalf("got %d", response.StatusCode)
	}
	if saved := api.text(t, `SELECT email || ' ' || owner::text FROM account`); saved != "dona@exemplo.com true" {
		t.Errorf("saved %q", saved)
	}
	if got := b.account(); got.Username != "dona@exemplo.com" {
		t.Errorf("logged in as %+v", got)
	}
	api.wantCounts(t, 1, 1, 0)
}

func TestOwnerCodeStopsWorkingOnceThereIsAnOwner(t *testing.T) {
	api := newAPI(t, withOwner)
	api.browser(t).mustCreate(ownerCode, goodSecret)
	b := api.browser(t)

	wantProblem(t, b.check(ownerCode), http.StatusGone, "convite_invalido")
	wantProblem(t, b.create(ownerCode, goodSecret), http.StatusGone, "convite_invalido")
	api.wantCounts(t, 1, 1, 0)

	// The invites keep working next to the owner.
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b.mustCreate(inviteToken, goodSecret)
}

func TestWrongOrUnconfiguredOwnerCodeIsRefused(t *testing.T) {
	configured := newAPI(t, withOwner)
	for _, code := range []string{ownerCode[1:], ownerCode + "x", strings.ToUpper(ownerCode), ""} {
		wantProblem(t, configured.browser(t).check(code), http.StatusGone, "convite_invalido")
		wantProblem(t, configured.browser(t).create(code, goodSecret), http.StatusGone, "convite_invalido")
	}
	configured.wantCounts(t, 0, 0, 0)

	unconfigured := newAPI(t)
	for _, code := range []string{ownerCode, ""} {
		wantProblem(t, unconfigured.browser(t).create(code, goodSecret), http.StatusGone, "convite_invalido")
	}
	unconfigured.wantCounts(t, 0, 0, 0)
}

// The lock holds both requests at the moment of saving, after both saw the invite as valid.
func TestSimultaneousRequestsCreateOneAccount(t *testing.T) {
	for name, value := range map[string]string{"invite": inviteToken, "owner code": ownerCode} {
		t.Run(name, func(t *testing.T) {
			api := newAPI(t, withOwner)
			if value == inviteToken {
				api.invite(t, "ana@x.com", inviteToken, time.Hour)
			}
			lock, err := api.pool.Begin(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = lock.Rollback(t.Context()) })
			if _, err := lock.Exec(t.Context(), `LOCK TABLE invite, account IN SHARE MODE`); err != nil {
				t.Fatal(err)
			}

			statuses := make(chan int, 2)
			for range 2 {
				b := api.browser(t)
				go func() { statuses <- b.create(value, goodSecret).StatusCode }()
			}
			deadline := time.Now().Add(3 * time.Second)
			for waiting := 0; waiting < 2; time.Sleep(10 * time.Millisecond) {
				// Outside the locking transaction, which would see the same activity on every look.
				err := api.pool.QueryRow(t.Context(), `SELECT count(*) FROM pg_stat_activity
					WHERE datname = current_database() AND wait_event_type = 'Lock'`).Scan(&waiting)
				if err != nil {
					t.Fatal(err)
				}
				if time.Now().After(deadline) {
					t.Fatalf("only %d requests reached the database", waiting)
				}
			}
			if err := lock.Rollback(t.Context()); err != nil {
				t.Fatal(err)
			}

			got := []int{<-statuses, <-statuses}
			if got[0]+got[1] != http.StatusCreated+http.StatusGone {
				t.Errorf("got %v, want one 201 and one 410", got)
			}
			api.wantCounts(t, 1, 1, 0)
		})
	}
}

func TestFailureInTheMiddleLeavesTheInviteUnused(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	// The session is the last thing saved, so the invite and the account were already written when it fails.
	api.exec(t, `ALTER TABLE session ADD CONSTRAINT broken CHECK (false) NOT VALID`)
	b := api.browser(t)

	response := b.create(inviteToken, goodSecret)
	if len(response.Cookies()) != 0 {
		t.Error("a cookie was set for a session that does not exist")
	}
	wantProblem(t, response, http.StatusInternalServerError, "erro_interno")
	api.wantCounts(t, 0, 0, 1)

	api.exec(t, `ALTER TABLE session DROP CONSTRAINT broken`)
	b.mustCreate(inviteToken, goodSecret)
}

// Ana@X.com with spaces around is the same person as ana@x.com, so it cannot become a second account.
func TestEmailIsTheSameWithOtherCapitalsAndSpaces(t *testing.T) {
	api := newAPI(t)
	api.invite(t, " Ana@X.com ", inviteToken, time.Hour)
	api.browser(t).mustCreate(inviteToken, goodSecret)
	if saved := api.text(t, `SELECT email FROM account`); saved != "ana@x.com" {
		t.Errorf("saved %q", saved)
	}

	api.invite(t, "ANA@x.com", "the-second-invite", time.Hour)
	b := api.browser(t)
	response := b.check("the-second-invite")
	if got := decode[invitation](t, response); got.Email != "ana@x.com" {
		t.Errorf("the invite shows %q", got.Email)
	}
	wantProblem(t, b.create("the-second-invite", goodSecret), http.StatusGone, "convite_invalido")
	api.wantCounts(t, 1, 1, 1)
}

func TestAnotherWebsiteCannotUseAnInvite(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)
	body := object(t, map[string]any{"convite": inviteToken, "senha": goodSecret})
	for _, path := range []string{checkPath, accountsPath} {
		wantProblem(t, b.send(http.MethodPost, path, body, "Sec-Fetch-Site", "cross-site", "Origin", "https://evil.test"),
			http.StatusForbidden, "origem_recusada")
		wantProblem(t, b.send(http.MethodPost, path, body, "Origin", "https://evil.test"), http.StatusForbidden, "origem_recusada")
	}
	api.wantCounts(t, 0, 0, 1)
}

func TestCreatingAnAccountEndsTheSessionThisBrowserHad(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)
	b.login(maria)
	old := b.cookie("fa_sessao")

	b.mustCreate(inviteToken, goodSecret)

	if got := b.account(); got.Username != "ana@x.com" {
		t.Errorf("logged in as %s", got.Username)
	}
	wantProblem(t, api.browser(t).do(http.MethodGet, accountPath, "Cookie", "fa_sessao="+old), http.StatusUnauthorized, "sem_sessao")
}

func TestLogsNeverHoldThePasswordTheInviteTheCodeOrTheEmail(t *testing.T) {
	api := newAPI(t, withOwner)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)
	b.check(inviteToken)
	b.check("invented-invite")
	b.create(inviteToken, "curta12")
	b.create(inviteToken, goodSecret)
	b.create(inviteToken, goodSecret)
	b.create(ownerCode, goodSecret)
	session := b.cookie("fa_sessao")

	api.pool.Close()
	wantProblem(t, b.check(inviteToken), http.StatusInternalServerError, "erro_interno")
	wantProblem(t, b.create(ownerCode, goodSecret), http.StatusInternalServerError, "erro_interno")

	logs := api.logs.String()
	if !strings.Contains(logs, "o pedido falhou") {
		t.Error("the logs do not tell that a request failed")
	}
	for _, secret := range []string{
		inviteToken, "invented-invite", ownerCode, goodSecret, "curta12", session, "ana@x.com", "dona@exemplo.com",
	} {
		if secret == "" || strings.Contains(logs, secret) {
			t.Errorf("the logs hold %q", secret)
		}
	}
}

// The link is read before the password is hashed, so it can die in between. Saving has to look again.
func TestInviteThatDiesWhileTheAccountIsBeingSavedCreatesNothing(t *testing.T) {
	for name, kill := range map[string]string{
		"expired":   `UPDATE invite SET expires_at = now() - interval '1 second'`,
		"cancelled": `DELETE FROM invite`,
		"replaced":  `UPDATE invite SET token_hash = '\x00'`,
	} {
		t.Run(name, func(t *testing.T) {
			api := newAPI(t)
			api.invite(t, "ana@x.com", inviteToken, time.Hour)
			lock, err := api.pool.Begin(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = lock.Rollback(t.Context()) })
			// Reading stays free, so the request sees a live invite and stops only when it tries to spend it.
			if _, err := lock.Exec(t.Context(), `LOCK TABLE invite IN SHARE MODE`); err != nil {
				t.Fatal(err)
			}

			answer := make(chan *http.Response, 1)
			b := api.browser(t)
			go func() { answer <- b.create(inviteToken, goodSecret) }()
			deadline := time.Now().Add(3 * time.Second)
			for waiting := 0; waiting < 1; time.Sleep(10 * time.Millisecond) {
				err := api.pool.QueryRow(t.Context(), `SELECT count(*) FROM pg_stat_activity
					WHERE datname = current_database() AND wait_event_type = 'Lock'`).Scan(&waiting)
				if err != nil {
					t.Fatal(err)
				}
				if time.Now().After(deadline) {
					t.Fatal("the request never reached the database")
				}
			}
			if _, err := lock.Exec(t.Context(), kill); err != nil {
				t.Fatal(err)
			}
			if err := lock.Commit(t.Context()); err != nil {
				t.Fatal(err)
			}

			response := <-answer
			if len(response.Cookies()) != 0 {
				t.Error("a refused invite set a cookie")
			}
			wantProblem(t, response, http.StatusGone, "convite_invalido")
			if accounts, sessions := api.count(t, "account"), api.count(t, "session"); accounts != 0 || sessions != 0 {
				t.Errorf("%d accounts and %d sessions, want none", accounts, sessions)
			}
		})
	}
}

// A dead link is refused before the password is looked at, so it can never cost a password hashing.
func TestDeadLinkIsRefusedBeforeThePasswordIsLookedAt(t *testing.T) {
	api := newAPI(t)
	wantProblem(t, api.browser(t).create("never-generated", "short"), http.StatusGone, "convite_invalido")
}
