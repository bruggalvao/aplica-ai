package application_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/api/apitest"
	"github.com/lucasmarujo/FastApply/backend/internal/app"
	"github.com/lucasmarujo/FastApply/backend/internal/config"
	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const (
	address = "http://localhost:8080"
	path    = "/v1/applications"
)

type application struct {
	ID        string   `json:"id"`
	Company   string   `json:"empresa"`
	Role      string   `json:"cargo"`
	Platform  string   `json:"plataforma"`
	Stage     string   `json:"etapa"`
	Fit       *float64 `json:"aderencia"`
	Salary    *string  `json:"salario"`
	Keywords  []string `json:"palavras"`
	History   []step   `json:"historico"`
	SentAt    int64    `json:"enviadaEm"`
	UpdatedAt int64    `json:"atualizadaEm"`
	ByRobot   bool     `json:"peloRobo"`
	Archived  bool     `json:"arquivada"`
	Notes     string   `json:"notas"`
}

type step struct {
	Stage string `json:"etapa"`
	At    int64  `json:"em"`
}

type page struct {
	Items      []application `json:"dados"`
	Number     int           `json:"pagina"`
	Limit      int           `json:"limite"`
	Count      int           `json:"quantidade"`
	Total      int           `json:"total"`
	TotalPages int           `json:"totalPaginas"`
}

// testAPI is the whole API, with a real database.
type testAPI struct {
	handler http.Handler
	pool    *pgxpool.Pool
	spec    *openapi3.T
	logs    *bytes.Buffer
}

func newAPI(t *testing.T) *testAPI {
	t.Helper()
	cfg := config.Config{
		PublicURL: &url.URL{Scheme: "http", Host: "localhost:8080"},
		PortalURL: &url.URL{Scheme: "http", Host: "localhost:5173"},
	}
	api := &testAPI{pool: databasetest.New(t), spec: apitest.Load(t), logs: &bytes.Buffer{}}
	// slog handlers lock around each write, so the buffer is safe until a test reads it.
	log := slog.New(slog.NewJSONHandler(api.logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	api.handler = servidor.Novo(log, app.Routes(cfg, api.pool, log)...).Handler
	return api
}

// person makes requests with their own session.
type person struct {
	t       *testing.T
	api     *testAPI
	cookies []*http.Cookie
}

// login gives username an account from an invite the first time, and logs in with its password after that.
func (a *testAPI) login(t *testing.T, username string) *person {
	t.Helper()
	const password = "senha-boa-de-teste"
	email := username + "@exemplo.com"
	visitor := &person{t: t, api: a}
	var exists bool
	if err := a.pool.QueryRow(t.Context(), `SELECT EXISTS (SELECT 1 FROM account WHERE email = $1)`, email).Scan(&exists); err != nil {
		t.Fatal(err)
	}
	route, body, status := "/v1/auth/login", map[string]string{"email": email, "senha": password}, http.StatusOK
	if !exists {
		token := "invite-of-" + email
		hash := sha256.Sum256([]byte(token))
		if _, err := a.pool.Exec(t.Context(), `INSERT INTO invite (email, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, email, hash[:]); err != nil {
			t.Fatal(err)
		}
		route, body, status = "/v1/accounts", map[string]string{"convite": token, "senha": password}, http.StatusCreated
	}
	response := visitor.do(http.MethodPost, route, toJSON(t, body))
	if response.StatusCode != status {
		t.Fatalf("logging in as %s answered %d, want %d", username, response.StatusCode, status)
	}
	visitor.cookies = response.Cookies()
	return visitor
}

// do checks every response against the contract.
func (p *person) do(method, target, body string, headers ...string) *http.Response {
	p.t.Helper()
	request := httptest.NewRequestWithContext(p.t.Context(), method, address+target, strings.NewReader(body))
	for i := 0; i+1 < len(headers); i += 2 {
		request.Header.Set(headers[i], headers[i+1])
	}
	for _, cookie := range p.cookies {
		request.AddCookie(cookie)
	}
	recorder := httptest.NewRecorder()
	p.api.handler.ServeHTTP(recorder, request)
	response := recorder.Result()
	response.Request = request
	apitest.CheckResponse(p.t, p.api.spec, response)
	return response
}

var lastKey atomic.Int64

func newKey() string { return "key-" + strconv.FormatInt(lastKey.Add(1), 10) }

func (p *person) post(body, key string) *http.Response {
	p.t.Helper()
	return p.do(http.MethodPost, path, body, "Idempotency-Key", key)
}

func (p *person) create(company, role, platform string) application {
	p.t.Helper()
	response := p.post(toJSON(p.t, map[string]string{"empresa": company, "cargo": role, "plataforma": platform}), newKey())
	return want[application](p.t, response, http.StatusCreated)
}

func (p *person) show(id string) application {
	p.t.Helper()
	return want[application](p.t, p.do(http.MethodGet, path+"/"+id, ""), http.StatusOK)
}

func (p *person) list(query string) page {
	p.t.Helper()
	return want[page](p.t, p.do(http.MethodGet, path+query, ""), http.StatusOK)
}

func toJSON(t *testing.T, value any) string {
	t.Helper()
	raw, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func want[T any](t *testing.T, response *http.Response, status int) T {
	t.Helper()
	raw, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != status {
		t.Fatalf("%s %s = %d, want %d: %s", response.Request.Method, response.Request.URL.Path, response.StatusCode, status, raw)
	}
	var value T
	if err := json.Unmarshal(raw, &value); err != nil {
		t.Fatal(err)
	}
	return value
}

// wantProblem also checks that the error names these fields and no others.
func wantProblem(t *testing.T, response *http.Response, status int, code string, fields ...string) {
	t.Helper()
	body := want[struct {
		Code   string `json:"codigo"`
		Fields []struct {
			Name string `json:"campo"`
		} `json:"campos"`
	}](t, response, status)
	var named []string
	for _, field := range body.Fields {
		named = append(named, field.Name)
	}
	if body.Code != code || !slices.Equal(named, fields) {
		t.Errorf("got %s naming %v, want %s naming %v", body.Code, named, code, fields)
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

func (a *testAPI) wantStored(t *testing.T, applications, stages int) {
	t.Helper()
	if gotApplications, gotStages := a.count(t, "application"), a.count(t, "application_stage"); gotApplications != applications || gotStages != stages {
		t.Errorf("stored %d applications and %d stages, want %d and %d", gotApplications, gotStages, applications, stages)
	}
}
