package application_test

import (
	"net/http"
	"testing"
	"time"
)

// Looking at the applications is using the app too, so these routes keep the person logged in.
func TestUsingAProtectedRouteRenewsTheSession(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	aboutToEnd := func() {
		if _, err := api.pool.Exec(t.Context(), `UPDATE session SET expires_at = now() + interval '1 day'`); err != nil {
			t.Fatal(err)
		}
	}
	left := func() (left time.Duration) {
		if err := api.pool.QueryRow(t.Context(), `SELECT expires_at - clock_timestamp() FROM session`).Scan(&left); err != nil {
			t.Fatal(err)
		}
		return left
	}

	aboutToEnd()
	response := maria.do(http.MethodPost, path, "{}", "Origin", "https://evil.test", "Sec-Fetch-Site", "cross-site")
	wantProblem(t, response, http.StatusForbidden, "origem_recusada")
	if len(response.Cookies()) != 0 || left() > 24*time.Hour {
		t.Errorf("another website renewed the session: cookies %v, %v left", response.Cookies(), left())
	}

	response = maria.do(http.MethodGet, path, "")
	want[page](t, response, http.StatusOK)
	if cookies := response.Cookies(); len(cookies) != 1 || cookies[0].Name != "fa_sessao" || cookies[0].MaxAge != 30*24*60*60 {
		t.Errorf("unexpected cookies: %v", cookies)
	}
	if got := left(); got < 30*24*time.Hour-time.Minute {
		t.Errorf("the session has %v left, want 30 days", got)
	}
}
