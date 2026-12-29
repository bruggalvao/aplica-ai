package auth_test

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/api/apitest"
	"github.com/lucasmarujo/FastApply/backend/internal/auth"
	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const (
	portal      = "http://localhost:5173"
	accountPath = "/v1/account"

	maria = "maria@exemplo.com"
	joao  = "joao@exemplo.com"
)

type testAPI struct {
	url   string
	login *auth.Auth
	pool  *pgxpool.Pool
	spec  *openapi3.T
	logs  *safeBuffer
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
		pool: databasetest.New(t),
		spec: apitest.Load(t),
		logs: &safeBuffer{},
	}
	log := slogTo(api.logs)
	// One proxy, so that a test can pretend to come from any address.
	cfg := auth.Config{PublicURL: parse(t, "http://localhost:8080"), PortalURL: parse(t, portal), Proxies: 1}
	for _, change := range changes {
		change(&cfg)
	}
	api.login = auth.New(cfg, api.pool, log)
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
	// address is where the requests come from, unless a test sends another X-Forwarded-For.
	address string
}

// browser has an address of its own, as a person in another network does.
func (a *testAPI) browser(t *testing.T) *browser {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	return &browser{t, a, &http.Client{
		Jar:           jar,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}, newAddress()}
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
	request.Header.Set("X-Forwarded-For", b.address)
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

// login enters as the person with this email, who gets an account from an invite the first time.
func (b *browser) login(email string) {
	b.t.Helper()
	if b.api.count(b.t, "account WHERE email = '"+email+"'") == 0 {
		token := "invite-of-" + email
		b.api.invite(b.t, email, token, time.Hour)
		b.mustCreate(token, goodSecret)
		return
	}
	if response := b.enter(email, goodSecret); response.StatusCode != http.StatusOK {
		b.t.Fatalf("logging in answered %d", response.StatusCode)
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
