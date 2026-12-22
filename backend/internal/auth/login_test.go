package auth_test

import (
	"bytes"
	"crypto/sha256"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/lucasmarujo/FastApply/backend/internal/discord"
)

type account struct {
	ID        string  `json:"id"`
	Username  string  `json:"usuario"`
	Name      string  `json:"nome"`
	AvatarURL *string `json:"foto_url"`
	Email     *string `json:"email"`
	Owner     bool    `json:"dono"`
}

func (b *browser) account() account {
	b.t.Helper()
	return decode[account](b.t, b.wantStatus(http.StatusOK, http.MethodGet, accountPath))
}

func TestMemberLogsInAndSeesTheirAccount(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	api.provider.prepare("good", maria, nil)

	response := b.finish(b.start(), "good")
	if response.StatusCode != http.StatusFound || response.Header.Get("Location") != portal {
		t.Fatalf("got %d to %q", response.StatusCode, response.Header.Get("Location"))
	}
	for _, cookie := range response.Cookies() {
		if !cookie.HttpOnly || cookie.SameSite != http.SameSiteLaxMode || cookie.Path != "/" {
			t.Errorf("unsafe cookie: %+v", cookie)
		}
		if cookie.Name == "fa_sessao" && cookie.MaxAge != 30*24*60*60 {
			t.Errorf("session cookie lasts %d seconds", cookie.MaxAge)
		}
	}

	got := b.account()
	if got.Username != "maria" || got.Name != "Maria Silva" || got.AvatarURL != nil {
		t.Errorf("unexpected account: %+v", got)
	}
}

func TestLoggingInAgainKeepsTheAccountAndRefreshesTheProfile(t *testing.T) {
	api := newAPI(t)
	first := api.browser(t)
	first.login(maria)
	before := first.account()

	avatar := "abc123"
	second := api.browser(t)
	second.login(discord.Person{ID: maria.ID, Username: "maria2", DisplayName: "Maria S.", Avatar: &avatar})
	after := second.account()

	if after.ID != before.ID {
		t.Errorf("account changed from %s to %s", before.ID, after.ID)
	}
	if after.Username != "maria2" || after.Name != "Maria S." || after.AvatarURL == nil ||
		*after.AvatarURL != "https://cdn.discordapp.com/avatars/101/abc123.png" {
		t.Errorf("profile not refreshed: %+v", after)
	}
}

func TestSimultaneousFirstLoginsCreateOneAccount(t *testing.T) {
	api := newAPI(t)
	api.provider.prepare("good", maria, nil)
	const logins = 8
	done := make(chan string, logins)
	for range logins {
		b := api.browser(t)
		state := b.start()
		go func() { done <- b.finish(state, "good").Header.Get("Location") }()
	}
	for range logins {
		if location := <-done; location != portal {
			t.Errorf("login ended at %q", location)
		}
	}
	if accounts, sessions := api.count(t, "account"), api.count(t, "session"); accounts != 1 || sessions != logins {
		t.Errorf("%d accounts and %d sessions, want 1 and %d", accounts, sessions, logins)
	}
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
	if strings.Contains(rows, token) || strings.Contains(rows, "code-") {
		t.Error("the database holds the token or the Discord code")
	}
}

func TestLoggingInAgainInTheSameBrowserReplacesItsSession(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	b.login(maria)
	old := b.cookie("fa_sessao")
	b.login(joao)

	if got := b.account(); got.Username != "joao" {
		t.Errorf("logged in as %s", got.Username)
	}
	wantProblem(t, api.browser(t).do(http.MethodGet, accountPath, "Cookie", "fa_sessao="+old), http.StatusUnauthorized, "sem_sessao")
}

func TestUnusualUserAgentDoesNotBreakTheLogin(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	api.provider.prepare("good", maria, nil)
	state := b.start()
	response := b.do(http.MethodGet, callbackPath+"?code=good&state="+state, "User-Agent", strings.Repeat("é\xff", 400))
	if location := response.Header.Get("Location"); location != portal {
		t.Errorf("login ended at %q", location)
	}
}
