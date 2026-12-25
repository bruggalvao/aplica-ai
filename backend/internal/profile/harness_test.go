package profile_test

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
	"strings"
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
	address     = "http://localhost:8080"
	rolesPath   = "/v1/roles"
	profilePath = "/v1/profile"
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

// login starts one more session of the same account, as another device does.
func (a *testAPI) login(t *testing.T, username string) *person {
	t.Helper()
	return a.enter(t, "/v1/auth/login", map[string]any{"email": username + "@exemplo.com", "senha": password}, http.StatusOK)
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

type profile struct {
	Roles         []string `json:"cargos"`
	CustomRoles   []string `json:"cargos_proprios"`
	Levels        []string `json:"niveis"`
	WorkModes     []string `json:"modalidades"`
	AcceptsAbroad bool     `json:"aceita_exterior"`
	City          string   `json:"cidade"`
	SearchHours   []int    `json:"horarios"`
	SavedAt       *string  `json:"salvo_em"`
}

func (p *person) read() profile {
	p.t.Helper()
	return want[profile](p.t, p.do(http.MethodGet, profilePath, ""), http.StatusOK)
}

func (p *person) put(body map[string]any) *http.Response {
	p.t.Helper()
	return p.do(http.MethodPut, profilePath, toJSON(p.t, body))
}

func (p *person) save(body map[string]any) profile {
	p.t.Helper()
	return want[profile](p.t, p.put(body), http.StatusOK)
}

// valid is a profile that can be saved, with some fields replaced. A nil value takes the field out.
func valid(changes map[string]any) map[string]any {
	body := map[string]any{
		"cargos":          []string{"ml-engineer"},
		"cargos_proprios": []string{},
		"niveis":          []string{"pleno"},
		"modalidades":     []string{"remoto"},
		"aceita_exterior": false,
		"cidade":          "",
		"horarios":        []int{8, 18},
	}
	for field, value := range changes {
		if value == nil {
			delete(body, field)
			continue
		}
		body[field] = value
	}
	return body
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

// wantProblem also checks that the error names these fields and no others. It returns the message of each one.
func wantProblem(t *testing.T, response *http.Response, status int, code string, fields ...string) map[string]string {
	t.Helper()
	body := want[struct {
		Code   string `json:"codigo"`
		Fields []struct {
			Name    string `json:"campo"`
			Message string `json:"mensagem"`
		} `json:"campos"`
	}](t, response, status)
	var named []string
	messages := map[string]string{}
	for _, field := range body.Fields {
		named = append(named, field.Name)
		messages[field.Name] = field.Message
	}
	if body.Code != code || !slices.Equal(named, fields) {
		t.Errorf("got %s naming %v, want %s naming %v", body.Code, named, code, fields)
	}
	return messages
}
