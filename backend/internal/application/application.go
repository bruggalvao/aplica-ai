// Package application stores each person's job applications.
package application

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const path = "/v1/applications"

var (
	errNotFound      = request.Refusal{Status: http.StatusNotFound, Code: problem.NotFound, Detail: "Esta candidatura não existe."}
	errStageNotFound = request.Refusal{Status: http.StatusNotFound, Code: problem.NotFound, Detail: "Esta mudança de etapa não existe."}
	errKeyReused     = request.Refusal{Status: http.StatusConflict, Code: problem.Conflict, Detail: "Este código de envio já foi usado em outra candidatura."}
	errStale         = request.Refusal{Status: http.StatusConflict, Code: problem.Conflict, Detail: "Esta candidatura mudou depois que você abriu. Recarregue para ver como ela está."}
	errFirstStage    = request.Refusal{Status: http.StatusConflict, Code: problem.Conflict, Detail: "A primeira etapa não pode ser desfeita."}
	errNotLastStage  = request.Refusal{Status: http.StatusConflict, Code: problem.Conflict, Detail: "Só a última mudança de etapa pode ser desfeita."}
)

// Guard only lets a request through with a live session, and says whose it is.
type Guard func(next func(w http.ResponseWriter, r *http.Request, accountID string)) http.Handler

type Applications struct {
	pool    *pgxpool.Pool
	queries *queries.Queries
	guard   Guard
	log     *slog.Logger
}

func New(pool *pgxpool.Pool, guard Guard, log *slog.Logger) *Applications {
	return &Applications{pool: pool, queries: queries.New(pool), guard: guard, log: log}
}

func (a *Applications) Routes() []servidor.Route {
	return []servidor.Route{
		{Pattern: "GET " + path, Handler: a.guard(a.list)},
		{Pattern: "POST " + path, Handler: a.guard(a.create)},
		{Pattern: "GET " + path + "/{id}", Handler: a.guard(a.show)},
		{Pattern: "PATCH " + path + "/{id}/stage", Handler: a.guard(a.changeStage)},
		{Pattern: "DELETE " + path + "/{id}/stages/{em}", Handler: a.guard(a.undoStage)},
		{Pattern: "PATCH " + path + "/{id}/notes", Handler: a.guard(a.writeNotes)},
		{Pattern: "PATCH " + path + "/{id}/archive", Handler: a.guard(a.archive)},
	}
}

type response struct {
	ID       string  `json:"id"`
	Company  string  `json:"empresa"`
	Role     string  `json:"cargo"`
	Platform string  `json:"plataforma"`
	Stage    string  `json:"etapa"`
	History  []stage `json:"historico"`
	Notes    string  `json:"notas"`
	Archived bool    `json:"arquivada"`
	SentAt   int64   `json:"enviadaEm"`
	// UpdatedAt also tells a stale screen from a current one.
	UpdatedAt int64 `json:"atualizadaEm"`

	// Nothing fills these in yet: they wait for the robot.
	Fit      *int     `json:"aderencia"`
	Salary   *string  `json:"salario"`
	Keywords []string `json:"palavras"`
	ByRobot  bool     `json:"peloRobo"`

	// Job is nil in an application created by hand.
	Job *job `json:"vaga"`
}

// job is the copy that the application keeps, except for the rating, which is the current one.
type job struct {
	// ID is nil after the job leaves the database.
	ID       *string `json:"id"`
	URL      string  `json:"url"`
	WorkMode *string `json:"modalidade"`
	City     *string `json:"cidade"`
	Abroad   bool    `json:"exterior"`
	Level    *string `json:"nivel"`
	Salary   *string `json:"salario"`
	Rating   *int16  `json:"nota"`
	// Description is only filled in when one application is opened.
	Description *string `json:"descricao,omitempty"`
}

type stage struct {
	Name string `json:"etapa"`
	At   int64  `json:"em"`
}

func toResponse(row queries.FindApplicationRow) response {
	history := make([]stage, len(row.Stages))
	for i := range history {
		history[i] = stage{row.Stages[i], row.Entered[i].UnixMilli()}
	}
	return response{
		ID:        row.ID,
		Company:   row.Company,
		Role:      row.Role,
		Platform:  row.Platform,
		Stage:     history[len(history)-1].Name,
		History:   history,
		Notes:     row.Notes,
		Archived:  row.Archived,
		SentAt:    row.SentAt.UnixMilli(),
		UpdatedAt: row.UpdatedAt.UnixMilli(),
		Keywords:  []string{},
		Job:       toJob(row),
	}
}

func toJob(row queries.FindApplicationRow) *job {
	if row.JobUrl == nil {
		return nil
	}
	return &job{
		ID:       row.JobID,
		URL:      *row.JobUrl,
		WorkMode: row.JobWorkMode,
		City:     row.JobCity,
		Abroad:   row.JobAbroad != nil && *row.JobAbroad,
		Level:    row.JobLevel,
		Salary:   row.JobSalary,
		Rating:   row.Rating,
	}
}

func (a *Applications) list(w http.ResponseWriter, r *http.Request, accountID string) {
	query, ok := request.ParseQuery(w, r)
	if !ok {
		return
	}
	f := readFilter(query)
	if len(query.Wrong) > 0 {
		request.Refuse(w, query.Wrong...)
		return
	}
	total, err := a.queries.CountApplications(r.Context(), queries.CountApplicationsParams{
		AccountID:       accountID,
		IncludeArchived: f.includeArchived,
		Platform:        f.platform,
		Search:          f.search,
		Stage:           f.stage,
	})
	if err != nil {
		a.fail(w, r, err)
		return
	}
	rows, err := a.queries.ListApplications(r.Context(), queries.ListApplicationsParams{
		AccountID:       accountID,
		IncludeArchived: f.includeArchived,
		Platform:        f.platform,
		Search:          f.search,
		Stage:           f.stage,
		Skipped:         int32((f.page - 1) * f.limit),
		PageSize:        int32(f.limit),
	})
	if err != nil {
		a.fail(w, r, err)
		return
	}
	items := make([]response, len(rows))
	for i, row := range rows {
		items[i] = toResponse(queries.FindApplicationRow(row))
	}
	request.WriteJSON(w, http.StatusOK, request.NewPage(items, f.page, f.limit, total))
}

func (a *Applications) show(w http.ResponseWriter, r *http.Request, accountID string) {
	row, err := find(r.Context(), a.queries, r.PathValue("id"), accountID)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	opened := toResponse(row)
	if opened.Job != nil {
		opened.Job.Description, err = a.queries.FindJobDescription(r.Context(), queries.FindJobDescriptionParams{ID: row.ID, AccountID: accountID})
		if errors.Is(err, pgx.ErrNoRows) {
			err = errNotFound
		}
		if err != nil {
			a.fail(w, r, err)
			return
		}
	}
	request.WriteJSON(w, http.StatusOK, opened)
}

// find gives the same answer for an unknown, malformed or someone else's id.
func find(ctx context.Context, q *queries.Queries, id, accountID string) (queries.FindApplicationRow, error) {
	if !request.IsUUID(id) {
		return queries.FindApplicationRow{}, errNotFound
	}
	row, err := q.FindApplication(ctx, queries.FindApplicationParams{ID: id, AccountID: accountID})
	if errors.Is(err, pgx.ErrNoRows) {
		return row, errNotFound
	}
	return row, err
}

func (a *Applications) create(w http.ResponseWriter, r *http.Request, accountID string) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	key, ok := request.Key(w, r)
	if !ok {
		return
	}
	input, wrong := readNew(body)
	if len(wrong) > 0 {
		request.RefuseFields(w, wrong)
		return
	}
	row, created, err := a.save(r.Context(), accountID, key, input)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	request.WriteJSON(w, status, toResponse(row))
}

// save returns the application that already has this key, if there is one, instead of creating another.
func (a *Applications) save(ctx context.Context, accountID, key string, input newApplication) (row queries.FindApplicationRow, created bool, err error) {
	err = pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		sentAt := request.Now()
		id, err := q.CreateApplication(ctx, queries.CreateApplicationParams{
			AccountID:      accountID,
			IdempotencyKey: key,
			Company:        input.company,
			Role:           input.role,
			Platform:       input.platform,
			SearchText:     Searchable(input.company + " " + input.role),
			SentAt:         sentAt,
		})
		switch {
		case err == nil:
			created = true
			err = q.AddStage(ctx, queries.AddStageParams{ApplicationID: id, Position: 1, Stage: FirstStage, EnteredAt: sentAt})
		case errors.Is(err, pgx.ErrNoRows):
			id, err = q.FindApplicationByKey(ctx, queries.FindApplicationByKeyParams{AccountID: accountID, IdempotencyKey: key})
		}
		if err != nil {
			return err
		}
		if row, err = find(ctx, q, id, accountID); err != nil {
			return err
		}
		if (newApplication{row.Company, row.Role, row.Platform}) != input {
			return errKeyReused
		}
		return nil
	})
	return row, created, err
}

func (a *Applications) fail(w http.ResponseWriter, r *http.Request, err error) {
	request.Fail(w, r, a.log, err)
}
