package app_test

import (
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
