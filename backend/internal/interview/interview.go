// Package interview stores the interviews of each person's applications.
package interview

import (
	"context"
	"crypto/subtle"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const (
	path = "/v1/interviews"
	// applicationKey is the name PostgreSQL gave the link from an interview to its application.
	applicationKey      = "interview_application_id_account_id_fkey"
	foreignKeyViolation = "23503"
)

var (
	errNotFound            = request.Refusal{Status: http.StatusNotFound, Code: problem.NotFound, Detail: "Esta entrevista não existe."}
	errApplicationNotFound = request.Refusal{Status: http.StatusNotFound, Code: problem.NotFound, Detail: "Esta candidatura não existe."}
	errKeyReused           = request.Refusal{Status: http.StatusConflict, Code: problem.Conflict, Detail: "Este código de envio já foi usado em outra entrevista."}
	// errUnknownApplication is a wrong field of the request, not a missing resource.
	errUnknownApplication = errors.New("application of another account, or unknown")
)

// Guard only lets a request through with a live session, and says whose it is.
type Guard func(next func(w http.ResponseWriter, r *http.Request, accountID string)) http.Handler

type Interviews struct {
	pool    *pgxpool.Pool
	queries *queries.Queries
	guard   Guard
	log     *slog.Logger
}

func New(pool *pgxpool.Pool, guard Guard, log *slog.Logger) *Interviews {
	return &Interviews{pool: pool, queries: queries.New(pool), guard: guard, log: log}
}

func (i *Interviews) Routes() []servidor.Route {
	return []servidor.Route{
		{Pattern: "GET " + path, Handler: i.guard(i.inPeriod)},
		{Pattern: "POST " + path, Handler: i.guard(i.create)},
		{Pattern: "GET " + path + "/{id}", Handler: i.guard(i.show)},
		{Pattern: "PATCH " + path + "/{id}", Handler: i.guard(i.reschedule)},
		{Pattern: "PATCH " + path + "/{id}/cancel", Handler: i.guard(i.cancel)},
		{Pattern: "GET /v1/applications/{id}/interviews", Handler: i.guard(i.ofApplication)},
	}
}

type response struct {
	ID            string `json:"id"`
	ApplicationID string `json:"candidaturaId"`
	Title         string `json:"titulo"`
	StartsAt      int64  `json:"inicio"`
	Minutes       int32  `json:"minutos"`
	TimeZone      string `json:"fuso"`
	Cancelled     bool   `json:"cancelada"`
	// UpdatedAt also tells a stale screen from a current one.
	UpdatedAt int64 `json:"atualizadaEm"`
}

func toResponse(row queries.FindInterviewRow) response {
	return response{
		ID:            row.ID,
		ApplicationID: row.ApplicationID,
		Title:         row.Title,
		StartsAt:      row.StartsAt.UnixMilli(),
		Minutes:       row.Minutes,
		TimeZone:      row.TimeZone,
		Cancelled:     row.Cancelled,
		UpdatedAt:     row.UpdatedAt.UnixMilli(),
	}
}

// find gives the same answer for an unknown, malformed or someone else's id.
func find(ctx context.Context, q *queries.Queries, id, accountID string) (queries.FindInterviewRow, error) {
	if !request.IsUUID(id) {
		return queries.FindInterviewRow{}, errNotFound
	}
	row, err := q.FindInterview(ctx, queries.FindInterviewParams{ID: id, AccountID: accountID})
	if errors.Is(err, pgx.ErrNoRows) {
		return row, errNotFound
	}
	return row, err
}

func (i *Interviews) show(w http.ResponseWriter, r *http.Request, accountID string) {
	row, err := find(r.Context(), i.queries, r.PathValue("id"), accountID)
	if err != nil {
		i.fail(w, r, err)
		return
	}
	request.WriteJSON(w, http.StatusOK, toResponse(row))
}

func (i *Interviews) ofApplication(w http.ResponseWriter, r *http.Request, accountID string) {
	ctx, id := r.Context(), r.PathValue("id")
	owns := false
	if request.IsUUID(id) {
		var err error
		if owns, err = i.queries.OwnsApplication(ctx, queries.OwnsApplicationParams{ID: id, AccountID: accountID}); err != nil {
			i.fail(w, r, err)
			return
		}
	}
	if !owns {
		i.fail(w, r, errApplicationNotFound)
		return
	}
	rows, err := i.queries.ListApplicationInterviews(ctx, queries.ListApplicationInterviewsParams{ApplicationID: id, AccountID: accountID})
	if err != nil {
		i.fail(w, r, err)
		return
	}
	items := make([]response, len(rows))
	for n, row := range rows {
		items[n] = toResponse(queries.FindInterviewRow(row))
	}
	request.WriteJSON(w, http.StatusOK, items)
}

func (i *Interviews) create(w http.ResponseWriter, r *http.Request, accountID string) {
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
	row, created, err := i.save(r.Context(), accountID, key, input)
	if errors.Is(err, errUnknownApplication) {
		request.RefuseFields(w, []problem.Field{{Name: "candidaturaId", Message: "Esta candidatura não existe."}})
		return
	}
	if err != nil {
		i.fail(w, r, err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	request.WriteJSON(w, status, toResponse(row))
}

// save returns the interview that already has this key, if the request repeats the one that created it.
func (i *Interviews) save(ctx context.Context, accountID, key string, input newInterview) (row queries.FindInterviewRow, created bool, err error) {
	hash := input.hash()
	err = pgx.BeginFunc(ctx, i.pool, func(tx pgx.Tx) error {
		q := i.queries.WithTx(tx)
		owns, err := q.OwnsApplication(ctx, queries.OwnsApplicationParams{ID: input.applicationID, AccountID: accountID})
		if err != nil {
			return err
		}
		if !owns {
			return errUnknownApplication
		}
		id, err := q.CreateInterview(ctx, queries.CreateInterviewParams{
			AccountID:      accountID,
			ApplicationID:  input.applicationID,
			IdempotencyKey: key,
			RequestHash:    hash,
			Title:          input.title,
			StartsAt:       input.startsAt,
			Minutes:        input.minutes,
			TimeZone:       input.timeZone,
			UpdatedAt:      request.Now(),
		})
		var failure *pgconn.PgError
		switch {
		case err == nil:
			created = true
		// The application was deleted after OwnsApplication found it.
		case errors.As(err, &failure) && failure.Code == foreignKeyViolation && failure.ConstraintName == applicationKey:
			return errUnknownApplication
		case errors.Is(err, pgx.ErrNoRows):
			first, err := q.FindInterviewByKey(ctx, queries.FindInterviewByKeyParams{AccountID: accountID, IdempotencyKey: key})
			if err != nil {
				return err
			}
			if subtle.ConstantTimeCompare(first.RequestHash, hash) != 1 {
				return errKeyReused
			}
			id = first.ID
		default:
			return err
		}
		row, err = find(ctx, q, id, accountID)
		return err
	})
	return row, created, err
}

func (i *Interviews) fail(w http.ResponseWriter, r *http.Request, err error) {
	request.Fail(w, r, i.log, err)
}

// startsAtLeast keeps a broken number from becoming an interview in 1970.
var startsAtLeast = time.Date(2000, time.January, 1, 0, 0, 0, 0, time.UTC)
