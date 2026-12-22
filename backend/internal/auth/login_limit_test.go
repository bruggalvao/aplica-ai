package auth_test

import (
	"crypto/sha256"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	"github.com/lucasmarujo/FastApply/backend/internal/auth"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

// The block must look the same for both, or it would tell which emails have an account.
var limitedEmails = map[string]string{"with account": "ana@x.com", "without account": "ninguem@x.com"}

func (b *browser) wrongPasswords(email string, times int) {
	b.t.Helper()
	for i := range times {
		if response := b.enter(email, wrongSecret); response.StatusCode != http.StatusUnauthorized {
			b.t.Fatalf("wrong password %d answered %d", i+1, response.StatusCode)
		}
	}
}

// failedAt saves wrong passwords as if they had happened that long ago, so that no test has to wait.
func (a *testAPI) failedAt(t *testing.T, email string, times int, ago time.Duration) {
	t.Helper()
	hash := sha256.Sum256([]byte(email))
	a.exec(t, `INSERT INTO login_failure (email_hash, failed_at)
		SELECT $1, now() - make_interval(secs => $2) FROM generate_series(1, $3::int)`, hash[:], ago.Seconds(), times)
}

// secondInstance is another process of the API on the same database, with nothing in common in memory.
func (a *testAPI) secondInstance(t *testing.T) *testAPI {
	t.Helper()
	other := *a
	cfg := auth.Config{PublicURL: parse(t, "http://localhost:8080"), PortalURL: parse(t, portal), Proxies: 1}
	other.login = auth.New(cfg, a.provider, a.pool, slogTo(a.logs))
	server := httptest.NewServer(servidor.Novo(slogTo(a.logs), other.login.Routes()...).Handler)
	t.Cleanup(server.Close)
	other.url = server.URL
	return &other
}

func TestTenWrongPasswordsBlockTheEmail(t *testing.T) {
	for name, email := range limitedEmails {
		t.Run(name, func(t *testing.T) {
			api := withAccount(t)
			b := api.browser(t)
			b.wrongPasswords(email, 10)

			// Not even the right password gets in: otherwise the block would tell a guess that worked.
			response := b.enter(email, goodSecret)
			wait, err := strconv.Atoi(response.Header.Get("Retry-After"))
			if err != nil || wait < 890 || wait > 900 || len(response.Cookies()) != 0 {
				t.Errorf("Retry-After %q and %d cookies", response.Header.Get("Retry-After"), len(response.Cookies()))
			}
			got := decode[refusal](t, response)
			if response.StatusCode != http.StatusTooManyRequests || got.Code != "muitas_tentativas" ||
				got.Detail != "Foram muitas tentativas. Espere 15 minutos para tentar de novo." {
				t.Errorf("got %d %+v", response.StatusCode, got)
			}
		})
	}
}

func TestRightPasswordStartsTheCountAgain(t *testing.T) {
	api := withAccount(t)
	b := api.browser(t)
	for range 2 {
		b.wrongPasswords("ana@x.com", 9)
		if response := b.enter("ana@x.com", goodSecret); response.StatusCode != http.StatusOK {
			t.Fatalf("the right password answered %d", response.StatusCode)
		}
		if got := api.count(t, "login_failure"); got != 0 {
			t.Fatalf("%d wrong passwords left after a right one", got)
		}
	}
}

// Ten in 15 minutes block for 15 minutes from the tenth, however they are spread. Older ones are forgotten.
func TestOnlyTheWrongPasswordsOfTheLastFifteenMinutesCount(t *testing.T) {
	for name, email := range limitedEmails {
		t.Run(name, func(t *testing.T) {
			api := withAccount(t)
			b := api.browser(t)
			api.failedAt(t, email, 9, 14*time.Minute)
			b.wrongPasswords(email, 1)
			wantBlocked(t, b.enter(email, goodSecret))

			api.exec(t, `DELETE FROM login_failure`)
			api.failedAt(t, email, 9, 16*time.Minute)
			b.wrongPasswords(email, 9)
			b.wrongPasswords(email, 1)
			wantBlocked(t, b.enter(email, goodSecret))
		})
	}
}

func TestBlockEndsFifteenMinutesAfterTheTenth(t *testing.T) {
	api := withAccount(t)
	b := api.browser(t)
	api.failedAt(t, "ana@x.com", 10, 14*time.Minute)

	response := b.enter("ana@x.com", goodSecret)
	if wait, err := strconv.Atoi(response.Header.Get("Retry-After")); err != nil || wait < 50 || wait > 60 {
		t.Errorf("Retry-After = %q, want the minute that is left", response.Header.Get("Retry-After"))
	}
	// Asking while blocked does not push the end further away.
	api.exec(t, `UPDATE login_failure SET failed_at = failed_at - interval '1 minute'`)
	if response := b.enter("ana@x.com", goodSecret); response.StatusCode != http.StatusOK {
		t.Errorf("15 minutes after the tenth: %d", response.StatusCode)
	}
}

func TestBlockOfOneEmailTouchesNothingElse(t *testing.T) {
	api := withAccount(t)
	api.invite(t, "bia@x.com", "invite-of-bia", time.Hour)
	bia := api.browser(t)
	bia.mustCreate("invite-of-bia", goodSecret)
	ana := api.browser(t)
	ana.enter("ana@x.com", goodSecret)
	api.browser(t).wrongPasswords("ana@x.com", 10)

	if response := api.browser(t).enter("bia@x.com", goodSecret); response.StatusCode != http.StatusOK {
		t.Errorf("another email answered %d", response.StatusCode)
	}
	ana.wantStatus(http.StatusOK, http.MethodGet, accountPath)
	api.browser(t).login(maria)
	api.invite(t, "caio@x.com", inviteToken, time.Hour)
	api.browser(t).mustCreate(inviteToken, goodSecret)
}

// What the API refuses without looking at a password is no guess, and must not lock the person out.
func TestRefusedRequestsDoNotCount(t *testing.T) {
	api := withAccount(t)
	b := api.browser(t)
	for range 11 {
		wrongFields(t, b.enter("ana@x.com", ""))
		wantProblem(t, b.enter("ana@x.com", wrongSecret, "Origin", "https://evil.test"), http.StatusForbidden, "origem_recusada")
	}
	if got := api.count(t, "login_failure"); got != 0 {
		t.Errorf("%d wrong passwords counted", got)
	}
}

// The record could not be read: the person may be guessing all the same, so it stays counted.
func TestFailureAfterTheCountKeepsIt(t *testing.T) {
	api := withAccount(t)
	api.exec(t, `UPDATE account SET password_hash = 'registro-estragado'`)

	wantProblem(t, api.browser(t).enter("ana@x.com", goodSecret), http.StatusInternalServerError, "erro_interno")

	if got := api.count(t, "login_failure"); got != 1 {
		t.Errorf("%d wrong passwords counted, want 1", got)
	}
}

// A restart or another instance of the API must not give ten new tries.
func TestBlockIsKeptInTheDatabase(t *testing.T) {
	api := withAccount(t)
	api.browser(t).wrongPasswords("ana@x.com", 10)

	wantBlocked(t, api.secondInstance(t).browser(t).enter("ana@x.com", goodSecret))
}

func TestEveryAttemptSweepsWhatNoBlockCanStillNeed(t *testing.T) {
	api := newAPI(t)
	api.failedAt(t, "velho@x.com", 3, 31*time.Minute)
	api.failedAt(t, "recente@x.com", 2, 20*time.Minute)

	api.browser(t).wrongPasswords("ana@x.com", 1)

	if got := api.count(t, "login_failure"); got != 3 {
		t.Errorf("%d rows, want the 2 recent ones and the new one", got)
	}
}
