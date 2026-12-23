package interview_test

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
	path     = "/v1/interviews"
	saoPaulo = "America/Sao_Paulo"
)

type interview struct {
	ID            string `json:"id"`
	ApplicationID string `json:"candidaturaId"`
	Title         string `json:"titulo"`
	StartsAt      int64  `json:"inicio"`
	Minutes       int    `json:"minutos"`
	TimeZone      string `json:"fuso"`
	Cancelled     bool   `json:"cancelada"`
	UpdatedAt     int64  `json:"atualizadaEm"`
}

// application keeps only what the interviews must leave as it was.
type application struct {
	ID        string          `json:"id"`
	Stage     string          `json:"etapa"`
	History   json.RawMessage `json:"historico"`
	Notes     string          `json:"notas"`
	Archived  bool            `json:"arquivada"`
	UpdatedAt int64           `json:"atualizadaEm"`
}

type page struct {
	Items      []interview `json:"dados"`
	Number     int         `json:"pagina"`
	Limit      int         `json:"limite"`
	Count      int         `json:"quantidade"`
	Total      int         `json:"total"`
	TotalPages int         `json:"totalPaginas"`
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

func (a *testAPI) exec(t *testing.T, statement string, args ...any) {
	t.Helper()
	if _, err := a.pool.Exec(t.Context(), statement, args...); err != nil {
		t.Fatal(err)
	}
}

func (a *testAPI) count(t *testing.T) int {
	t.Helper()
	var total int
	if err := a.pool.QueryRow(t.Context(), "SELECT count(*) FROM interview").Scan(&total); err != nil {
		t.Fatal(err)
	}
	return total
}

func (a *testAPI) wantStored(t *testing.T, interviews int) {
	t.Helper()
	if got := a.count(t); got != interviews {
		t.Errorf("stored %d interviews, want %d", got, interviews)
	}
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

// apply creates an application to hang interviews on.
func (p *person) apply(company string) application {
	p.t.Helper()
	body := toJSON(p.t, map[string]string{"empresa": company, "cargo": "Dev", "plataforma": "Gupy"})
	return want[application](p.t, p.do(http.MethodPost, "/v1/applications", body, "Idempotency-Key", newKey()), http.StatusCreated)
}

func (p *person) showApplication(id string) application {
	p.t.Helper()
	return want[application](p.t, p.do(http.MethodGet, "/v1/applications/"+id, ""), http.StatusOK)
}

// at is a whole minute, in the instants the API keeps.
func at(year int, month time.Month, day, hour, minute int) int64 {
	location, err := time.LoadLocation(saoPaulo)
	if err != nil {
		panic(err)
	}
	return time.Date(year, month, day, hour, minute, 0, 0, location).UnixMilli()
}

// fields are what a valid request to schedule sends.
func fields(applicationID string, startsAt int64, minutes int) map[string]any {
	return map[string]any{"candidaturaId": applicationID, "titulo": "Conversa com RH", "inicio": startsAt, "minutos": minutes, "fuso": saoPaulo}
}

func (p *person) post(body map[string]any, key string) *http.Response {
	p.t.Helper()
	return p.do(http.MethodPost, path, toJSON(p.t, body), "Idempotency-Key", key)
}

func (p *person) schedule(applicationID string, startsAt int64, minutes int) interview {
	p.t.Helper()
	return want[interview](p.t, p.post(fields(applicationID, startsAt, minutes), newKey()), http.StatusCreated)
}

func (p *person) show(id string) interview {
	p.t.Helper()
	return want[interview](p.t, p.do(http.MethodGet, path+"/"+id, ""), http.StatusOK)
}

func (p *person) ofApplication(id string) []interview {
	p.t.Helper()
	return want[[]interview](p.t, p.do(http.MethodGet, "/v1/applications/"+id+"/interviews", ""), http.StatusOK)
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

func ids(interviews []interview) []string {
	names := make([]string, len(interviews))
	for i, item := range interviews {
		names[i] = item.ID
	}
	return names
}
