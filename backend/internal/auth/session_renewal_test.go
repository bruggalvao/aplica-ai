package auth_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/auth"
	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
)

// The number of the spec (C9), written again here so that changing it in the code fails these tests.
const thirtyDays = 30 * 24 * time.Hour

// timeLeft is how long the only session still has, by the clock of the database.
func (a *testAPI) timeLeft(t *testing.T) time.Duration {
	t.Helper()
	var left time.Duration
	if err := a.pool.QueryRow(t.Context(), `SELECT expires_at - clock_timestamp() FROM session`).Scan(&left); err != nil {
		t.Fatal(err)
	}
	return left
}

// expiresIn moves the end of every session, which is how these tests let time pass.
func (a *testAPI) expiresIn(t *testing.T, left time.Duration) {
	t.Helper()
	a.exec(t, `UPDATE session SET expires_at = now() + make_interval(secs => $1)`, left.Seconds())
}

func (a *testAPI) expiry(t *testing.T) time.Time {
	t.Helper()
	var expiresAt time.Time
	if err := a.pool.QueryRow(t.Context(), `SELECT expires_at FROM session`).Scan(&expiresAt); err != nil {
		t.Fatal(err)
	}
	return expiresAt
}

func (a *testAPI) wantFullLifetime(t *testing.T) {
	t.Helper()
	if left := a.timeLeft(t); left > thirtyDays || left < thirtyDays-time.Minute {
		t.Errorf("the session still has %v, want 30 days", left)
	}
}

func sessionCookies(response *http.Response) []*http.Cookie {
	return slices.DeleteFunc(response.Cookies(), func(cookie *http.Cookie) bool {
		return !strings.HasSuffix(cookie.Name, "fa_sessao")
	})
}

func wantNoSessionCookie(t *testing.T, response *http.Response) {
	t.Helper()
	if cookies := sessionCookies(response); len(cookies) != 0 {
		t.Errorf("%s %s wrote the cookie: %v", response.Request.Method, response.Request.URL.Path, cookies)
	}
}

func wantSessionCookie(t *testing.T, response *http.Response, name, value string, secure bool) {
	t.Helper()
	cookies := sessionCookies(response)
	if len(cookies) != 1 {
		t.Fatalf("got %d session cookies, want 1: %v", len(cookies), cookies)
	}
	got := cookies[0]
	if got.Name != name || value != "" && got.Value != value || got.MaxAge != 30*24*60*60 || got.Path != "/" ||
		!got.HttpOnly || got.SameSite != http.SameSiteLaxMode || got.Secure != secure {
		t.Errorf("unexpected session cookie: %+v", got)
	}
}

func TestEveryWayInGivesASessionOfThirtyDays(t *testing.T) {
	for name, enter := range map[string]func(t *testing.T, api *testAPI) *http.Response{
		"new account": func(t *testing.T, api *testAPI) *http.Response {
			api.invite(t, "ana@x.com", inviteToken, time.Hour)
			return api.browser(t).create(inviteToken, goodSecret)
		},
		"email and password": func(t *testing.T, api *testAPI) *http.Response {
			api.invite(t, "ana@x.com", inviteToken, time.Hour)
			api.browser(t).mustCreate(inviteToken, goodSecret)
			api.exec(t, `DELETE FROM session`)
			return api.browser(t).enter("ana@x.com", goodSecret)
		},
	} {
		t.Run(name, func(t *testing.T) {
			api := newAPI(t)
			wantSessionCookie(t, enter(t, api), "fa_sessao", "", false)
			api.wantFullLifetime(t)
		})
	}
}

// Using the app is what keeps the person logged in: the same cookie, good for 30 days again.
func TestUsingTheSessionRenewsItWithTheSameCookie(t *testing.T) {
	for name, test := range map[string]struct {
		publicURL, cookie string
		secure            bool
	}{
		"http":  {"http://localhost:8080", "fa_sessao", false},
		"https": {"https://api.exemplo.com", "__Host-fa_sessao", true},
	} {
		t.Run(name, func(t *testing.T) {
			api := newAPI(t, func(cfg *auth.Config) { cfg.PublicURL = parse(t, test.publicURL) })
			api.invite(t, "ana@x.com", inviteToken, time.Hour)
			token := sessionCookies(api.browser(t).create(inviteToken, goodSecret))[0].Value
			api.expiresIn(t, 24*time.Hour)

			// By hand: the jar of the test would not send a Secure cookie over plain HTTP.
			response := api.browser(t).wantStatus(http.StatusOK, http.MethodGet, accountPath, "Cookie", test.cookie+"="+token)

			wantSessionCookie(t, response, test.cookie, token, test.secure)
			api.wantFullLifetime(t)
		})
	}
}

func TestEveryAccessRouteWithASessionRenewsIt(t *testing.T) {
	// The owner, so that the invite routes answer too.
	api := newAPI(t, withOwner)
	b := api.browser(t)
	b.mustCreate(ownerCode, goodSecret)

	for _, route := range []struct {
		method, path, body string
		status             int
	}{
		{http.MethodGet, accountPath, "", http.StatusOK},
		{http.MethodGet, sessionsPath, "", http.StatusOK},
		// The session was used, even to ask for something that does not exist.
		{http.MethodDelete, sessionsPath + "/01a275da-ccea-77a1-a09b-000000000000", "", http.StatusNotFound},
		{http.MethodGet, guestsPath, "", http.StatusOK},
		{http.MethodPost, invitesPath, `{"email":"ana@exemplo.com"}`, http.StatusCreated},
		{http.MethodDelete, invitesPath + "/01a275da-ccea-77a1-a09b-000000000000", "", http.StatusNotFound},
		{http.MethodPut, blockPath("01a275da-ccea-77a1-a09b-000000000000"), "", http.StatusNotFound},
		{http.MethodDelete, blockPath("01a275da-ccea-77a1-a09b-000000000000"), "", http.StatusNotFound},
	} {
		api.expiresIn(t, 24*time.Hour)

		response := b.send(route.method, route.path, route.body)

		if response.StatusCode != route.status {
			t.Fatalf("%s %s = %d, want %d", route.method, route.path, response.StatusCode, route.status)
		}
		wantSessionCookie(t, response, "fa_sessao", b.cookie("fa_sessao"), false)
		api.wantFullLifetime(t)
	}
}

// Without this, every request would write to the database.
func TestSessionIsWrittenAtMostOnceAnHour(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	b.login(maria)

	api.expiresIn(t, thirtyDays-59*time.Minute)
	before := api.expiry(t)
	wantNoSessionCookie(t, b.wantStatus(http.StatusOK, http.MethodGet, accountPath))
	if after := api.expiry(t); !after.Equal(before) {
		t.Errorf("renewed less than an hour after the last time: %v became %v", before, after)
	}

	api.expiresIn(t, thirtyDays-61*time.Minute)
	wantSessionCookie(t, b.wantStatus(http.StatusOK, http.MethodGet, accountPath), "fa_sessao", "", false)
	api.wantFullLifetime(t)
}

func TestUsingOneDeviceDoesNotRenewTheOther(t *testing.T) {
	api := newAPI(t)
	phone, laptop := api.browser(t), api.browser(t)
	phone.login(maria)
	laptop.login(maria)
	api.expiresIn(t, 24*time.Hour)

	phone.account()

	renewed := api.count(t, `session WHERE expires_at > now() + interval '29 days'`)
	waiting := api.count(t, `session WHERE expires_at <= now() + interval '1 day'`)
	if renewed != 1 || waiting != 1 {
		t.Errorf("%d sessions renewed and %d left alone, want one of each", renewed, waiting)
	}
}

func TestRequestFromAnotherWebsiteDoesNotRenew(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	b.login(maria)
	own := sessionsPath + "/" + b.sessions()[0].ID
	api.expiresIn(t, 24*time.Hour)
	before := api.expiry(t)

	for method, path := range map[string]string{http.MethodPost: logoutPath, http.MethodDelete: own} {
		response := b.do(method, path, "Origin", "https://evil.test", "Sec-Fetch-Site", "cross-site")
		wantNoSessionCookie(t, response)
		wantProblem(t, response, http.StatusForbidden, "origem_recusada")
	}

	if after := api.expiry(t); !after.Equal(before) {
		t.Errorf("another website renewed the session: %v became %v", before, after)
	}
}

// A second Set-Cookie could give back the cookie that leaving has just erased.
func TestLogoutNeverRenewsTheCookieItErases(t *testing.T) {
	api := newAPI(t)
	phone, laptop := api.browser(t), api.browser(t)
	phone.login(maria)
	laptop.login(maria)
	token := phone.cookie("fa_sessao")
	api.expiresIn(t, 24*time.Hour)

	response := phone.wantStatus(http.StatusNoContent, http.MethodPost, logoutPath)

	if cookies := sessionCookies(response); len(cookies) != 1 || cookies[0].MaxAge >= 0 || cookies[0].Value != "" {
		t.Errorf("leaving wrote %v, want only the cookie that erases", cookies)
	}
	wantProblem(t, api.browser(t).do(http.MethodGet, accountPath, "Cookie", "fa_sessao="+token), http.StatusUnauthorized, "sem_sessao")
	laptop.account()
}

// renewalsInFlight sends requests that find the session while its row is locked, so that they are all waiting to
// renew it, and runs meanwhile before letting them go. It returns the answers.
func (a *testAPI) renewalsInFlight(t *testing.T, token string, requests int, meanwhile func(pgx.Tx)) []*http.Response {
	t.Helper()
	// A connection of its own: the requests may take every one of the pool.
	connection, err := pgx.ConnectConfig(t.Context(), a.pool.Config().ConnConfig)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = connection.Close(t.Context()) }()
	lock, err := connection.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = lock.Rollback(t.Context()) }()
	if _, err := lock.Exec(t.Context(), `SELECT 1 FROM session FOR UPDATE`); err != nil {
		t.Fatal(err)
	}

	answers := make(chan *http.Response, requests)
	for range requests {
		request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, a.url+accountPath, nil)
		if err != nil {
			t.Fatal(err)
		}
		request.Header.Set("Cookie", "fa_sessao="+token)
		go func() {
			response, err := http.DefaultClient.Do(request)
			if err != nil {
				t.Error(err)
			}
			answers <- response
		}()
	}

	// Two waiting are enough for a race. The pool may be too small to hold all of them at once.
	deadline := time.Now().Add(10 * time.Second)
	for waiting := 0; waiting < min(requests, 2); {
		if time.Now().After(deadline) {
			t.Fatalf("%d requests waiting to renew the session", waiting)
		}
		time.Sleep(20 * time.Millisecond)
		// Without this, a transaction keeps seeing the activity of its first look.
		if _, err := lock.Exec(t.Context(), `SELECT pg_stat_clear_snapshot()`); err != nil {
			t.Fatal(err)
		}
		if err := lock.QueryRow(t.Context(),
			`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
	}
	meanwhile(lock)
	if err := lock.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}

	responses := make([]*http.Response, requests)
	for i := range responses {
		response := receive(t, answers)
		if response == nil {
			t.FailNow()
		}
		t.Cleanup(func() { _ = response.Body.Close() })
		responses[i] = response
	}
	return responses
}

func TestRequestsAtOnceRenewTheSessionOnce(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	b.login(maria)
	api.expiresIn(t, 24*time.Hour)

	responses := api.renewalsInFlight(t, b.cookie("fa_sessao"), 8, func(pgx.Tx) {})

	written := 0
	for _, response := range responses {
		if response.StatusCode != http.StatusOK {
			t.Errorf("answered %d", response.StatusCode)
		}
		written += len(sessionCookies(response))
	}
	if written != 1 {
		t.Errorf("%d answers wrote the cookie, want 1", written)
	}
	api.wantFullLifetime(t)
}

// Ended between being found and being renewed: the renewal must not bring it back.
func TestSessionEndedWhileARequestWasInFlightStaysEnded(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	b.login(maria)
	api.expiresIn(t, 24*time.Hour)

	responses := api.renewalsInFlight(t, b.cookie("fa_sessao"), 1, func(lock pgx.Tx) {
		if _, err := lock.Exec(t.Context(), `DELETE FROM session`); err != nil {
			t.Fatal(err)
		}
	})

	wantNoSessionCookie(t, responses[0])
	if got := api.count(t, "session"); got != 0 {
		t.Errorf("%d sessions, want none", got)
	}
}

// The renewal query itself refuses a session that already ended, whatever the code around it does.
func TestExpiredSessionIsNeverRenewed(t *testing.T) {
	api := newAPI(t)
	api.browser(t).login(maria)
	api.expiresIn(t, -time.Second)
	var id string
	if err := api.pool.QueryRow(t.Context(), `SELECT id FROM session`).Scan(&id); err != nil {
		t.Fatal(err)
	}

	renewed, err := queries.New(api.pool).RenewSession(t.Context(), queries.RenewSessionParams{
		ID: id, LifetimeSeconds: thirtyDays.Seconds(), RenewBelowSeconds: thirtyDays.Seconds(),
	})

	if err != nil || renewed != 0 || api.timeLeft(t) > 0 {
		t.Errorf("renewed %d rows (%v), the session has %v left", renewed, err, api.timeLeft(t))
	}
}

// The session is still alive, so the person is served, and the next use tries to renew again.
func TestFailingToRenewStillAnswersTheRequest(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	b.login(maria)
	api.expiresIn(t, 24*time.Hour)
	api.exec(t, `CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused by the test'; END $$`)
	api.exec(t, `CREATE TRIGGER refuse_renewal BEFORE UPDATE ON session FOR EACH ROW EXECUTE FUNCTION refuse()`)

	response := b.wantStatus(http.StatusOK, http.MethodGet, accountPath)

	wantNoSessionCookie(t, response)
	logs := api.logs.String()
	if !strings.Contains(logs, "a sessão não foi renovada") || !strings.Contains(logs, "refused by the test") {
		t.Errorf("the failure was not logged: %s", logs)
	}
	if strings.Contains(logs, b.cookie("fa_sessao")) {
		t.Error("the log holds the token")
	}
}
