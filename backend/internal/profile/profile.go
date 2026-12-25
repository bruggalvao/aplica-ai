// Package profile stores what each person looks for, and serves the list of roles to choose from.
package profile

import (
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const path = "/v1/profile"

// Guard only lets a request through with a live session, and says whose it is.
type Guard func(next func(w http.ResponseWriter, r *http.Request, accountID string)) http.Handler

type Profiles struct {
	queries *queries.Queries
	guard   Guard
	log     *slog.Logger
	roles   catalog
}

func New(pool *pgxpool.Pool, guard Guard, log *slog.Logger) *Profiles {
	return &Profiles{queries: queries.New(pool), guard: guard, log: log, roles: parseRoles(rolesFile)}
}

// Routes has no address with an account in it: the session alone says whose profile it is.
func (p *Profiles) Routes() []servidor.Route {
	return []servidor.Route{
		{Pattern: "GET /v1/roles", Handler: noStore(p.guard(p.listRoles))},
		{Pattern: "GET " + path, Handler: noStore(p.guard(p.show))},
		{Pattern: "PUT " + path, Handler: noStore(p.guard(p.save))},
	}
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

type response struct {
	Roles         []string `json:"cargos"`
	CustomRoles   []string `json:"cargos_proprios"`
	Levels        []string `json:"niveis"`
	WorkModes     []string `json:"modalidades"`
	AcceptsAbroad bool     `json:"aceita_exterior"`
	City          string   `json:"cidade"`
	SearchHours   []int16  `json:"horarios"`
	// SavedAt is null for who never saved.
	SavedAt *time.Time `json:"salvo_em"`
}

func toResponse(row queries.Profile) response {
	return response{
		Roles:         row.Roles,
		CustomRoles:   row.CustomRoles,
		Levels:        row.Levels,
		WorkModes:     row.WorkModes,
		AcceptsAbroad: row.AcceptsAbroad,
		City:          row.City,
		SearchHours:   row.SearchHours,
		SavedAt:       &row.UpdatedAt,
	}
}

func (p *Profiles) listRoles(w http.ResponseWriter, _ *http.Request, _ string) {
	request.WriteJSON(w, http.StatusOK, map[string][]role{"cargos": p.roles.listed})
}

func (p *Profiles) show(w http.ResponseWriter, r *http.Request, accountID string) {
	row, err := p.queries.FindProfile(r.Context(), accountID)
	if errors.Is(err, pgx.ErrNoRows) {
		request.WriteJSON(w, http.StatusOK, response{
			Roles:       []string{},
			CustomRoles: []string{},
			Levels:      []string{},
			WorkModes:   []string{},
			SearchHours: []int16{8, 18},
		})
		return
	}
	if err != nil {
		request.Fail(w, r, p.log, err)
		return
	}
	request.WriteJSON(w, http.StatusOK, toResponse(row))
}

func (p *Profiles) save(w http.ResponseWriter, r *http.Request, accountID string) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	input, wrong := p.roles.read(body)
	if len(wrong) > 0 {
		request.RefuseFields(w, wrong)
		return
	}
	input.AccountID, input.UpdatedAt = accountID, request.Now()
	row, err := p.queries.SaveProfile(r.Context(), input)
	if err != nil {
		request.Fail(w, r, p.log, err)
		return
	}
	request.WriteJSON(w, http.StatusOK, toResponse(row))
}
