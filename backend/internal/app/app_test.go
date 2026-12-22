package app_test

import (
	"crypto/sha256"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"

	"github.com/lucasmarujo/FastApply/backend/api/apitest"
	"github.com/lucasmarujo/FastApply/backend/internal/app"
	"github.com/lucasmarujo/FastApply/backend/internal/config"
	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

// The fake page exists only in development, and the assets belong to the Swagger page.
var undocumented = []string{"GET /v1/dev/discord", "GET /docs/"}

func TestRealDiscordHasNoFakePageAndUsesSafeCookies(t *testing.T) {
	address := &url.URL{Scheme: "https", Host: "fastapply.test"}
	routes := app.Routes(config.Config{
		PublicURL: address,
		PortalURL: address,
		Discord:   config.Discord{ClientID: "id", ClientSecret: "secret", ServerID: "42"},
	}, nil, slog.New(slog.DiscardHandler))
	handler := servidor.Novo(slog.New(slog.DiscardHandler), routes...).Handler

	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "https://fastapply.test/v1/dev/discord", nil))
	if recorder.Code != http.StatusNotFound {
		t.Errorf("the fake page answered %d", recorder.Code)
	}

	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "https://fastapply.test/v1/auth/discord", nil))
	if location := recorder.Header().Get("Location"); !strings.HasPrefix(location, "https://discord.com/oauth2/authorize?") ||
		!strings.Contains(location, url.QueryEscape("https://fastapply.test/v1/auth/discord/callback")) {
		t.Errorf("login goes to %q", location)
	}
	cookies := recorder.Result().Cookies()
	if len(cookies) != 1 || !cookies[0].Secure || !strings.HasPrefix(cookies[0].Name, "__Host-") {
		t.Errorf("unsafe cookies: %v", cookies)
	}
}

func fakeConfig() config.Config {
	return config.Config{
		PublicURL: &url.URL{Scheme: "http", Host: "localhost:8080"},
		PortalURL: &url.URL{Scheme: "http", Host: "localhost:5173"},
		Discord:   config.Discord{Fake: true},
	}
}

func TestContractDescribesEveryRoute(t *testing.T) {
	registered := []string{"GET /healthz"}
	for _, route := range app.Routes(fakeConfig(), nil, slog.New(slog.DiscardHandler)) {
		if !slices.Contains(undocumented, route.Pattern) {
			registered = append(registered, route.Pattern)
		}
	}
	slices.Sort(registered)
	if documented := apitest.Patterns(apitest.Load(t)); !slices.Equal(registered, documented) {
		t.Errorf("routes and contract differ:\nroutes:   %v\ncontract: %v", registered, documented)
	}
}

func TestFakeDiscordLogsInOnlyOnLocalHosts(t *testing.T) {
	log := slog.New(slog.DiscardHandler)
	handler := servidor.Novo(log, app.Routes(fakeConfig(), databasetest.New(t), log)...).Handler
	get := func(target string, cookies []*http.Cookie) *http.Response {
		request := httptest.NewRequest(http.MethodGet, target, nil)
		for _, cookie := range cookies {
			request.AddCookie(cookie)
		}
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		return recorder.Result()
	}

	start := get("http://localhost:8080/v1/auth/discord", nil)
	page := get(start.Header.Get("Location"), nil)
	if page.StatusCode != http.StatusOK {
		t.Fatalf("fake page answered %d", page.StatusCode)
	}
	state := start.Header.Get("Location")[strings.Index(start.Header.Get("Location"), "state="):]
	back := "http://localhost:8080/v1/auth/discord/callback?code=falso:maria&" + state
	if end := get(back, start.Cookies()); end.Header.Get("Location") != "http://localhost:5173" {
		t.Errorf("login ended at %q", end.Header.Get("Location"))
	}

	for _, path := range []string{"/v1/auth/discord", "/v1/auth/discord/callback", "/v1/account", "/v1/dev/discord"} {
		if outside := get("http://exposto.test"+path, start.Cookies()); outside.StatusCode != http.StatusForbidden {
			t.Errorf("%s answered %d to an outside host", path, outside.StatusCode)
		}
	}
}

func TestOwnerCodeFromTheConfigurationOpensTheFirstAccess(t *testing.T) {
	cfg := fakeConfig()
	cfg.OwnerEmail, cfg.OwnerCode = "dona@exemplo.com", "0123456789abcdef0123456789abcdef"
	log := slog.New(slog.DiscardHandler)
	handler := servidor.Novo(log, app.Routes(cfg, databasetest.New(t), log)...).Handler

	body := strings.NewReader(`{"convite":"0123456789abcdef0123456789abcdef"}`)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "http://localhost:8080/v1/invites/check", body))
	if recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), `"primeiro_acesso":true`) {
		t.Errorf("got %d %s", recorder.Code, recorder.Body)
	}
}

// The whole first use through the real routes: the owner gets in, a guest gets in,
// each one sees only their own applications, and leaving ends the access.
func TestOwnerAndGuestUseTheAPIWithAccountsMadeFromALink(t *testing.T) {
	const code, invite = "0123456789abcdef0123456789abcdef", "the-token-of-the-guest"
	cfg := fakeConfig()
	cfg.OwnerEmail, cfg.OwnerCode = "dona@exemplo.com", code
	log := slog.New(slog.DiscardHandler)
	pool := databasetest.New(t)
	handler := servidor.Novo(log, app.Routes(cfg, pool, log)...).Handler

	call := func(session []*http.Cookie, method, path, body string, want int) *http.Response {
		t.Helper()
		request := httptest.NewRequest(method, "http://localhost:8080"+path, strings.NewReader(body))
		request.Header.Set("Idempotency-Key", "one-sending")
		for _, cookie := range session {
			request.AddCookie(cookie)
		}
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		if recorder.Code != want {
			t.Fatalf("%s %s = %d, want %d: %s", method, path, recorder.Code, want, recorder.Body)
		}
		return recorder.Result()
	}
	text := func(response *http.Response) string {
		t.Helper()
		body, err := io.ReadAll(response.Body)
		if err != nil {
			t.Fatal(err)
		}
		return string(body)
	}
	create := func(value string) []*http.Cookie {
		t.Helper()
		body := `{"convite":"` + value + `","senha":"senha-boa-de-teste"}`
		return call(nil, http.MethodPost, "/v1/accounts", body, http.StatusCreated).Cookies()
	}

	owner := create(code)
	call(owner, http.MethodPost, "/v1/applications", `{"empresa":"Acme","cargo":"Dev","plataforma":"Gupy"}`, http.StatusCreated)

	hash := sha256.Sum256([]byte(invite))
	if _, err := pool.Exec(t.Context(), `INSERT INTO invite (email, token_hash, expires_at)
		VALUES ('ana@x.com', $1, now() + interval '1 hour')`, hash[:]); err != nil {
		t.Fatal(err)
	}
	guest := create(invite)
	if seen := text(call(guest, http.MethodGet, "/v1/applications", "", http.StatusOK)); strings.Contains(seen, "Acme") {
		t.Errorf("the guest sees what the owner saved: %s", seen)
	}
	if seen := text(call(owner, http.MethodGet, "/v1/applications", "", http.StatusOK)); !strings.Contains(seen, "Acme") {
		t.Errorf("the owner does not see what they saved: %s", seen)
	}
	call(guest, http.MethodGet, "/v1/sessions", "", http.StatusOK)

	call(guest, http.MethodPost, "/v1/auth/logout", "", http.StatusNoContent)
	call(guest, http.MethodGet, "/v1/account", "", http.StatusUnauthorized)

	// Coming back: the guest logs in with email and password and finds their own account again.
	login := `{"email":"ana@x.com","senha":"senha-boa-de-teste"}`
	back := call(nil, http.MethodPost, "/v1/auth/login", login, http.StatusOK).Cookies()
	got := text(call(back, http.MethodGet, "/v1/account", "", http.StatusOK))
	if !strings.Contains(got, `"email":"ana@x.com"`) || !strings.Contains(got, `"dono":false`) {
		t.Errorf("the guest is told %s", got)
	}
	if seen := text(call(back, http.MethodGet, "/v1/applications", "", http.StatusOK)); strings.Contains(seen, "Acme") {
		t.Errorf("after logging in, the guest sees what the owner saved: %s", seen)
	}
	got = text(call(owner, http.MethodGet, "/v1/account", "", http.StatusOK))
	if !strings.Contains(got, `"email":"dona@exemplo.com"`) || !strings.Contains(got, `"dono":true`) {
		t.Errorf("the owner is told %s", got)
	}
}
