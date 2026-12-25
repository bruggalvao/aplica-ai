package job_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/api/apitest"
	"github.com/lucasmarujo/FastApply/backend/internal/app"
	"github.com/lucasmarujo/FastApply/backend/internal/config"
	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const (
	address  = "http://localhost:8080"
	jobsPath = "/v1/jobs"
)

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

func (a *testAPI) exec(t *testing.T, statement string, args ...any) {
	t.Helper()
	if _, err := a.pool.Exec(t.Context(), statement, args...); err != nil {
		t.Fatal(err)
	}
}

// person makes requests with their own session.
type person struct {
	t       *testing.T
	api     *testAPI
	cookies []*http.Cookie
}

const password = "senha-boa-de-teste"

// join creates an account from an invite and enters with it.
func (a *testAPI) join(t *testing.T, username string) *person {
	t.Helper()
	email := username + "@exemplo.com"
	token := "invite-of-" + email
	hash := sha256.Sum256([]byte(token))
	a.exec(t, `INSERT INTO invite (email, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, email, hash[:])
	return a.enter(t, "/v1/accounts", map[string]any{"convite": token, "senha": password}, http.StatusCreated)
}

func (a *testAPI) enter(t *testing.T, route string, body map[string]any, status int) *person {
	t.Helper()
	visitor := &person{t: t, api: a}
	response := visitor.do(http.MethodPost, route, toJSON(t, body))
	if response.StatusCode != status {
		t.Fatalf("%s answered %d, want %d", route, response.StatusCode, status)
	}
	visitor.cookies = response.Cookies()
	return visitor
}

// do checks every response against the contract.
func (p *person) do(method, target, body string, headers ...string) *http.Response {
	p.t.Helper()
	response := p.send(method, target, body, headers...)
	apitest.CheckResponse(p.t, p.api.spec, response)
	return response
}

func (p *person) send(method, target, body string, headers ...string) *http.Response {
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
	return response
}

// job is what a test saves straight into the database: no route creates one.
type job struct {
	source, title, company, url, description string
	level, workMode, city, salary            any
	publishedAt                              any
	abroad                                   bool
}

// store saves a job that has not reached anyone yet, and returns its id.
func (a *testAPI) store(t *testing.T, j job) string {
	t.Helper()
	if j.url == "" {
		j.url = "https://exemplo.com/vaga"
	}
	var id string
	err := a.pool.QueryRow(t.Context(), `INSERT INTO job
			(external_id, source, title, company, url, description, level, work_mode, city, abroad, salary, published_at)
		VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
		j.source, j.title, j.company, j.url, j.description, j.level, j.workMode, j.city, j.abroad, j.salary, j.publishedAt).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

// deliver makes the job reach the person, as the search will do.
func (a *testAPI) deliver(t *testing.T, username, jobID string, foundAt time.Time) {
	t.Helper()
	a.exec(t, `INSERT INTO account_job (account_id, job_id, found_at) SELECT id, $2, $3 FROM account WHERE email = $1`,
		username+"@exemplo.com", jobID, foundAt)
}

// newest is when the first job of a list was found.
var newest = time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC)

// deliverMany gives the person that many jobs, and returns their ids from the newest to the oldest.
func (a *testAPI) deliverMany(t *testing.T, username string, count int) []string {
	t.Helper()
	ids := make([]string, count)
	for i := range ids {
		ids[i] = a.store(t, job{source: "Gupy", title: fmt.Sprintf("Vaga %d", i), company: "Acme"})
		a.deliver(t, username, ids[i], newest.Add(-time.Duration(i)*time.Hour))
	}
	return ids
}

type item struct {
	ID       string  `json:"id"`
	Title    string  `json:"cargo"`
	Company  string  `json:"empresa"`
	Source   string  `json:"fonte"`
	WorkMode *string `json:"modalidade"`
	City     *string `json:"cidade"`
	Abroad   bool    `json:"exterior"`
	Level    *string `json:"nivel"`
	URL      string  `json:"url"`
	Unseen   bool    `json:"nova"`
	Favorite bool    `json:"favorita"`
	Rating   *int    `json:"nota"`
	FoundAt  string  `json:"encontrada_em"`
}

type opened struct {
	item
	Description string  `json:"descricao"`
	Salary      *string `json:"salario"`
	PublishedAt *string `json:"publicada_em"`
	Discarded   bool    `json:"descartada"`
	Application *struct {
		ID    string `json:"id"`
		Stage string `json:"etapa"`
	} `json:"candidatura"`
}

type list struct {
	Items []item `json:"itens"`
	Total int    `json:"total"`
	More  bool   `json:"tem_mais"`
}

func (l list) ids() []string {
	ids := make([]string, len(l.Items))
	for i, item := range l.Items {
		ids[i] = item.ID
	}
	return ids
}

func (p *person) list(query string) list {
	p.t.Helper()
	return want[list](p.t, p.do(http.MethodGet, jobsPath+query, ""), http.StatusOK)
}

func (p *person) open(id string) opened {
	p.t.Helper()
	return want[opened](p.t, p.do(http.MethodGet, jobsPath+"/"+id, ""), http.StatusOK)
}

// mark makes a change that must work. The change is a method and the end of the address, such as "PUT seen".
func (p *person) mark(id, change string) {
	p.t.Helper()
	method, mark, _ := strings.Cut(change, " ")
	response := p.do(method, jobsPath+"/"+id+"/"+mark, "")
	if response.StatusCode != http.StatusNoContent {
		p.t.Fatalf("%s = %d, want 204", change, response.StatusCode)
	}
}

func (p *person) rate(id, body string) *http.Response {
	p.t.Helper()
	return p.do(http.MethodPut, jobsPath+"/"+id+"/rating", body)
}

func (p *person) mustRate(id string, rating int) {
	p.t.Helper()
	if response := p.rate(id, fmt.Sprintf(`{"nota": %d}`, rating)); response.StatusCode != http.StatusNoContent {
		p.t.Fatalf("rating %d = %d, want 204", rating, response.StatusCode)
	}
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
