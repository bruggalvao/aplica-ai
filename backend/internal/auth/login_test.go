package auth_test

import (
	"bytes"
	"crypto/sha256"
	"net/http"
	"strings"
	"testing"
	"time"
)

type account struct {
	ID    string `json:"id"`
	Email string `json:"email"`
	Owner bool   `json:"dono"`
}

func (b *browser) account() account {
	b.t.Helper()
	return decode[account](b.t, b.wantStatus(http.StatusOK, http.MethodGet, accountPath))
}

func TestProtectedRouteRefusesRequestsWithoutALiveSession(t *testing.T) {
	api := newAPI(t)
	wantProblem(t, api.browser(t).do(http.MethodGet, accountPath), http.StatusUnauthorized, "sem_sessao")
	wantProblem(t, api.browser(t).do(http.MethodGet, accountPath, "Cookie", "fa_sessao=unknown"), http.StatusUnauthorized, "sem_sessao")
}

func TestSessionEndsThirtyDaysAfterTheLastUse(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	b.login(maria)

	var lifetime time.Duration
	if err := api.pool.QueryRow(t.Context(), `SELECT expires_at - created_at FROM session`).Scan(&lifetime); err != nil {
		t.Fatal(err)
	}
	if lifetime != thirtyDays {
		t.Errorf("session lasts %v", lifetime)
	}

	// 29 days without use: still in, and the 30 days start again.
	api.expiresIn(t, 24*time.Hour)
	b.account()
	api.wantFullLifetime(t)

	// More than 30 days without use.
	api.expiresIn(t, -time.Second)
	response := b.do(http.MethodGet, accountPath)
	wantNoSessionCookie(t, response)
	wantProblem(t, response, http.StatusUnauthorized, "sem_sessao")
	if left := api.timeLeft(t); left > 0 {
		t.Errorf("the session that ended got %v more", left)
	}
}

func TestDatabaseOnlyHoldsTheHashOfTheSession(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	b.login(maria)
	token := b.cookie("fa_sessao")
	if len(token) < 43 {
		t.Fatalf("token has %d characters, too few for 256 bits", len(token))
	}

	var hash []byte
	var rows string
	err := api.pool.QueryRow(t.Context(), `SELECT session.token_hash, session::text || account::text FROM session JOIN account ON account.id = account_id`).Scan(&hash, &rows)
	if err != nil {
		t.Fatal(err)
	}
	want := sha256.Sum256([]byte(token))
	if !bytes.Equal(hash, want[:]) {
		t.Error("the stored value is not the SHA-256 of the token")
	}
	if strings.Contains(rows, token) || strings.Contains(rows, goodSecret) {
		t.Error("the database holds the token or the password")
	}
}

func TestLoggingInAgainInTheSameBrowserReplacesItsSession(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	b.login(maria)
	old := b.cookie("fa_sessao")
	b.login(joao)

	if got := b.account(); got.Email != joao {
		t.Errorf("logged in as %s", got.Email)
	}
	wantProblem(t, api.browser(t).do(http.MethodGet, accountPath, "Cookie", "fa_sessao="+old), http.StatusUnauthorized, "sem_sessao")
}

func TestUnusualUserAgentDoesNotBreakTheLogin(t *testing.T) {
	api := newAPI(t)
	api.browser(t).login(maria)

	response := api.browser(t).enter(maria, goodSecret, "User-Agent", strings.Repeat("é\xff", 400))

	if response.StatusCode != http.StatusOK {
		t.Errorf("logging in answered %d", response.StatusCode)
	}
}

func TestLogsNeverHoldSecrets(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	b.login(maria)
	token := b.cookie("fa_sessao")
	wantProblem(t, b.enter(maria, wrongSecret), http.StatusUnauthorized, "credenciais_invalidas")

	api.pool.Close()
	wantProblem(t, b.enter(maria, goodSecret), http.StatusInternalServerError, "erro_interno")
	wantProblem(t, b.do(http.MethodGet, accountPath), http.StatusInternalServerError, "erro_interno")

	logs := api.logs.String()
	for _, secret := range []string{goodSecret, wrongSecret, token} {
		if secret == "" || strings.Contains(logs, secret) {
			t.Errorf("the logs hold %q", secret)
		}
	}
	if !strings.Contains(logs, "o pedido falhou") {
		t.Error("the logs do not tell that a request failed")
	}
}
