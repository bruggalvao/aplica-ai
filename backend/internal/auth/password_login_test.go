package auth_test

import (
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

const (
	passwordLoginPath = "/v1/auth/login"

	wrongSecret = "senha-errada-de-teste"
)

func (b *browser) enter(email, password string, headers ...string) *http.Response {
	b.t.Helper()
	return b.send(http.MethodPost, passwordLoginPath, object(b.t, map[string]any{"email": email, "senha": password}), headers...)
}

// withAccount is an API where ana@x.com already has an account with goodSecret.
func withAccount(t *testing.T) *testAPI {
	t.Helper()
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	api.browser(t).mustCreate(inviteToken, goodSecret)
	return api
}

func TestAccountTellsTheEmailAndWhoTheOwnerIs(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.browser(t)
	owner.mustCreate(ownerCode, goodSecret)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	invited := api.browser(t)
	invited.mustCreate(inviteToken, goodSecret)

	for name, test := range map[string]struct {
		browser *browser
		email   string
		owner   bool
	}{
		"owner":   {owner, "dona@exemplo.com", true},
		"invited": {invited, "ana@x.com", false},
	} {
		got := test.browser.account()
		if got.Email != test.email || got.Owner != test.owner {
			t.Errorf("%s: email %q and owner %t, want %q and %t", name, got.Email, got.Owner, test.email, test.owner)
		}
	}
}

// The portal shows the owner's screens from these two answers, without asking GET /v1/account again.
// The map tells a missing "dono" apart from a false one.
func TestCreatingAndLoggingInSayWhoTheOwnerIs(t *testing.T) {
	api := newAPI(t, withOwner)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)

	for email, test := range map[string]struct {
		invite string
		owner  bool
	}{
		"dona@exemplo.com": {ownerCode, true},
		"ana@x.com":        {inviteToken, false},
	} {
		created := decode[map[string]any](t, api.browser(t).create(test.invite, goodSecret))
		loggedIn := decode[map[string]any](t, api.browser(t).enter(email, goodSecret))
		for route, got := range map[string]map[string]any{accountsPath: created, passwordLoginPath: loggedIn} {
			if got["email"] != email || got["dono"] != test.owner {
				t.Errorf("%s: %s answered %v, want dono %t", email, route, got, test.owner)
			}
		}
	}
}

func TestRightPasswordLogsInAndAnswersLikeTheAccountRoute(t *testing.T) {
	api := withAccount(t)

	// The person is the same, however the phone keyboard writes the email.
	for _, email := range []string{"ana@x.com", " Ana@X.com "} {
		b := api.browser(t)
		response := b.enter(email, goodSecret)
		if response.StatusCode != http.StatusOK || response.Header.Get("Cache-Control") != "no-store" {
			t.Fatalf("%q: got %d with Cache-Control %q", email, response.StatusCode, response.Header.Get("Cache-Control"))
		}
		got := decode[map[string]any](t, response)
		want := decode[map[string]any](t, b.wantStatus(http.StatusOK, http.MethodGet, accountPath))
		if !reflect.DeepEqual(got, want) {
			t.Errorf("%q: the login answered %v, the account route %v", email, got, want)
		}
	}
}

func TestLoggingInEndsOnlyTheSessionThisBrowserHad(t *testing.T) {
	api := withAccount(t)
	otherDevice := api.browser(t)
	otherDevice.enter("ana@x.com", goodSecret)
	b := api.browser(t)
	b.login(maria)
	old := b.cookie("fa_sessao")

	b.enter("ana@x.com", goodSecret)

	if got := b.account(); got.Email != "ana@x.com" {
		t.Errorf("logged in as %s", got.Email)
	}
	wantProblem(t, api.browser(t).do(http.MethodGet, accountPath, "Cookie", "fa_sessao="+old), http.StatusUnauthorized, "sem_sessao")
	otherDevice.wantStatus(http.StatusOK, http.MethodGet, accountPath)
}

// Anyone can try any email, so the answer must not tell which emails have an account.
func TestWrongPasswordAndUnknownEmailGetTheSameAnswer(t *testing.T) {
	api := withAccount(t)
	var answers []string
	for _, email := range []string{"ana@x.com", "ninguem@x.com"} {
		b := api.browser(t)
		response := b.enter(email, wrongSecret)
		if response.StatusCode != http.StatusUnauthorized || len(response.Cookies()) != 0 {
			t.Fatalf("%s: got %d with %d cookies", email, response.StatusCode, len(response.Cookies()))
		}
		body, err := io.ReadAll(response.Body)
		if err != nil {
			t.Fatal(err)
		}
		answers = append(answers, string(body))
	}
	if answers[0] != answers[1] || !strings.Contains(answers[0], `"credenciais_invalidas"`) {
		t.Errorf("answers %q and %q", answers[0], answers[1])
	}
	if got := api.count(t, "session"); got != 1 {
		t.Errorf("%d sessions, want only the one from creating the account", got)
	}
}

func TestLoginNamesTheFieldThatCannotBeUsed(t *testing.T) {
	api := newAPI(t)
	for name, test := range map[string]struct{ body, field string }{
		"no email":       {`{"senha":"x"}`, "email"},
		"empty email":    {`{"email":"   ","senha":"x"}`, "email"},
		"email a number": {`{"email":1,"senha":"x"}`, "email"},
		"email too long": {`{"email":"` + strings.Repeat("a", 249) + `@x.com","senha":"x"}`, "email"},
		"email with NUL": {`{"email":"ana\u0000@x.com","senha":"x"}`, "email"},
		"no password":    {`{"email":"ana@x.com"}`, "senha"},
		"empty password": {`{"email":"ana@x.com","senha":""}`, "senha"},
		"password null":  {`{"email":"ana@x.com","senha":null}`, "senha"},
	} {
		got := wrongFields(t, api.browser(t).send(http.MethodPost, passwordLoginPath, test.body))
		if len(got) != 1 || got[test.field] == "" {
			t.Errorf("%s: named %v, want %s", name, got, test.field)
		}
	}
}

func TestLoginRefusesBadBodiesAndOtherWebsites(t *testing.T) {
	api := withAccount(t)
	b := api.browser(t)

	wantProblem(t, b.send(http.MethodPost, passwordLoginPath, `{"email":`), http.StatusBadRequest, "dados_invalidos")
	wantProblem(t, b.send(http.MethodPost, passwordLoginPath, `{"email":"`+strings.Repeat("a", 200<<10)+`"}`),
		http.StatusRequestEntityTooLarge, "pedido_grande")
	response := b.enter("ana@x.com", goodSecret, "Origin", "https://outro.example")
	if len(response.Cookies()) != 0 {
		t.Error("another website got a session")
	}
	wantProblem(t, response, http.StatusForbidden, "origem_recusada")
}

// A password of any length is compared, not judged: the rule about length is for choosing one.
func TestLoginDoesNotJudgeThePasswordLength(t *testing.T) {
	api := withAccount(t)
	for _, password := range []string{"a", strings.Repeat("a", 1000)} {
		wantProblem(t, api.browser(t).enter("ana@x.com", password), http.StatusUnauthorized, "credenciais_invalidas")
	}
}

func TestLoginLogsNeverHoldThePasswordTheEmailOrTheHash(t *testing.T) {
	api := withAccount(t)
	b := api.browser(t)
	b.enter("ana@x.com", goodSecret)
	session := b.cookie("fa_sessao")
	b.enter("ana@x.com", wrongSecret)
	b.enter("ninguem@x.com", wrongSecret)
	api.exec(t, `UPDATE account SET password_hash = 'registro-estragado'`)
	wantProblem(t, b.enter("ana@x.com", goodSecret), http.StatusInternalServerError, "erro_interno")
	api.pool.Close()
	wantProblem(t, b.enter("ana@x.com", goodSecret), http.StatusInternalServerError, "erro_interno")

	logs := api.logs.String()
	if !strings.Contains(logs, "o pedido falhou") {
		t.Error("the logs do not tell that a request failed")
	}
	for _, secret := range []string{goodSecret, wrongSecret, session, "ana@x.com", "ninguem@x.com", "argon2id", "registro-estragado"} {
		if secret == "" || strings.Contains(logs, secret) {
			t.Errorf("the logs hold %q", secret)
		}
	}
}

// An email without account must cost what a real one costs, or the time of the answer would tell them apart.
// Counting the calculations proves that without measuring time.
func TestEmailWithoutAccountCostsTheSameCalculation(t *testing.T) {
	api := withAccount(t)
	var costs []string
	api.login.WrapVerify(func(verify func(string, string) (bool, error)) func(string, string) (bool, error) {
		return func(stored, password string) (bool, error) {
			// Without the salt and the hash, what is left is the algorithm and the cost.
			costs = append(costs, strings.Join(strings.Split(stored, "$")[:4], "$"))
			return verify(stored, password)
		}
	})

	for _, email := range []string{"ana@x.com", "ninguem@x.com"} {
		wantProblem(t, api.browser(t).enter(email, wrongSecret), http.StatusUnauthorized, "credenciais_invalidas")
	}

	if len(costs) != 2 || costs[0] != costs[1] || costs[0] != "$argon2id$v=19$m=19456,t=2,p=1" {
		t.Errorf("calculations %q, want two with the current cost", costs)
	}
}
