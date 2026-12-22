package auth_test

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/api/apitest"
	"github.com/lucasmarujo/FastApply/backend/internal/auth"
	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
	"github.com/lucasmarujo/FastApply/backend/internal/discord"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const (
	portal       = "http://localhost:5173"
	loginPath    = "/v1/auth/discord"
	callbackPath = "/v1/auth/discord/callback"
	accountPath  = "/v1/account"
)

var (
	maria = discord.Person{ID: "101", Username: "maria", DisplayName: "Maria Silva"}
	joao  = discord.Person{ID: "102", Username: "joao", DisplayName: "João Souza"}
)

// stubProvider answers each code with what the test prepared for it.
type stubProvider struct {
	mu      sync.Mutex
	answers map[string]answer
	calls   int
}

type answer struct {
	person discord.Person
	err    error
}

func (p *stubProvider) AuthorizeURL(state string) string {
	return "https://discord.test/authorize?state=" + url.QueryEscape(state)
}

func (p *stubProvider) Identify(_ context.Context, code string) (discord.Person, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.calls++
	found, ok := p.answers[code]
	if !ok {
		return discord.Person{}, discord.ErrCodeRefused
	}
	return found.person, found.err
}

func (p *stubProvider) prepare(code string, person discord.Person, err error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.answers[code] = answer{person, err}
}

type testAPI struct {
	url      string
	login    *auth.Auth
	provider *stubProvider
	pool     *pgxpool.Pool
	spec     *openapi3.T
	logs     *safeBuffer
}

type safeBuffer struct {
	mu     sync.Mutex
	buffer bytes.Buffer
}

func (b *safeBuffer) Write(data []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buffer.Write(data)
}

func (b *safeBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buffer.String()
}

func newAPI(t *testing.T, changes ...func(*auth.Config)) *testAPI {
	t.Helper()
	api := &testAPI{
		provider: &stubProvider{answers: map[string]answer{}},
		pool:     databasetest.New(t),
		spec:     apitest.Load(t),
		logs:     &safeBuffer{},
	}
	log := slogTo(api.logs)
	// One proxy, so that a test can pretend to come from any address.
	cfg := auth.Config{PublicURL: parse(t, "http://localhost:8080"), PortalURL: parse(t, portal), Proxies: 1}
	for _, change := range changes {
		change(&cfg)
	}
	api.login = auth.New(cfg, api.provider, api.pool, log)
	server := httptest.NewServer(servidor.Novo(log, api.login.Routes()...).Handler)
	t.Cleanup(server.Close)
	api.url = server.URL
	return api
}

func slogTo(logs *safeBuffer) *slog.Logger {
	return slog.New(slog.NewJSONHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
}

func parse(t *testing.T, raw string) *url.URL {
	t.Helper()
	parsed, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	return parsed
}

// browser keeps cookies like a real one and checks every response against the contract.
type browser struct {
	t      *testing.T
	api    *testAPI
	client *http.Client
}

func (a *testAPI) browser(t *testing.T) *browser {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	return &browser{t, a, &http.Client{
		Jar:           jar,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

func (b *browser) do(method, path string, headers ...string) *http.Response {
	b.t.Helper()
	return b.send(method, path, "", headers...)
}

func (b *browser) send(method, path, body string, headers ...string) *http.Response {
	b.t.Helper()
	request, err := http.NewRequestWithContext(b.t.Context(), method, b.api.url+path, strings.NewReader(body))
	if err != nil {
		b.t.Fatal(err)
	}
	for i := 0; i+1 < len(headers); i += 2 {
		request.Header.Set(headers[i], headers[i+1])
	}
	response, err := b.client.Do(request)
	if err != nil {
		b.t.Fatal(err)
	}
	b.t.Cleanup(func() { _ = response.Body.Close() })
	apitest.CheckResponse(b.t, b.api.spec, response)
	return response
}

func (b *browser) start() (state string) {
	b.t.Helper()
	response := b.do(http.MethodGet, loginPath)
	if response.StatusCode != http.StatusFound {
		b.t.Fatalf("start answered %d", response.StatusCode)
	}
	return parse(b.t, response.Header.Get("Location")).Query().Get("state")
}

func (b *browser) finish(state, code string) *http.Response {
	b.t.Helper()
	return b.do(http.MethodGet, callbackPath+"?"+url.Values{"state": {state}, "code": {code}}.Encode())
}

func (b *browser) login(person discord.Person) {
	b.t.Helper()
	code := "code-" + person.ID
	b.api.provider.prepare(code, person, nil)
	response := b.finish(b.start(), code)
	if location := response.Header.Get("Location"); location != portal {
		b.t.Fatalf("login ended at %q", location)
	}
}

func (b *browser) cookie(name string) string {
	b.t.Helper()
	for _, cookie := range b.client.Jar.Cookies(parse(b.t, b.api.url)) {
		if cookie.Name == name {
			return cookie.Value
		}
	}
	return ""
}

func (b *browser) wantStatus(want int, method, path string, headers ...string) *http.Response {
	b.t.Helper()
	response := b.do(method, path, headers...)
	if response.StatusCode != want {
		b.t.Fatalf("%s %s = %d, want %d", method, path, response.StatusCode, want)
	}
	return response
}

func decode[T any](t *testing.T, response *http.Response) T {
	t.Helper()
	var value T
	if err := json.NewDecoder(response.Body).Decode(&value); err != nil {
		t.Fatal(err)
	}
	return value
}

func wantProblem(t *testing.T, response *http.Response, status int, code string) {
	t.Helper()
	body := decode[struct {
		Status int    `json:"status"`
		Code   string `json:"codigo"`
	}](t, response)
	if response.StatusCode != status || body.Status != status || body.Code != code {
		t.Errorf("got %d %+v, want %d %s", response.StatusCode, body, status, code)
	}
}

func (a *testAPI) count(t *testing.T, table string) int {
	t.Helper()
	var total int
	if err := a.pool.QueryRow(t.Context(), "SELECT count(*) FROM "+table).Scan(&total); err != nil {
		t.Fatal(err)
	}
	return total
}

func (a *testAPI) exec(t *testing.T, statement string, args ...any) {
	t.Helper()
	if _, err := a.pool.Exec(t.Context(), statement, args...); err != nil {
		t.Fatal(err)
	}
}
