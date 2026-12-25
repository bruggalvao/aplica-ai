// Package job shows each person the jobs that reached them, and keeps what they marked on each one.
package job

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const (
	path = "/v1/jobs"

	defaultLimit = 20
	maxLimit     = 50
	lowestRating = 1
	topRating    = 10

	everyJob = "todas"
	// highestID comes after every other id.
	highestID = "ffffffff-ffff-ffff-ffff-ffffffffffff"
)

// filters are the names that the queries know.
var filters = []string{"novas", everyJob, "favoritas", "com_nota"}

var (
	// errNotFound is the answer for a job that does not exist and for one that never reached this person.
	errNotFound = request.Refusal{Status: http.StatusNotFound, Code: problem.NotFound, Detail: "Esta vaga não existe."}
	errApplied  = request.Refusal{Status: http.StatusConflict, Code: problem.Conflict, Detail: "Esta vaga já está em Candidaturas."}
)

// Guard only lets a request through with a live session, and says whose it is.
type Guard func(next func(w http.ResponseWriter, r *http.Request, accountID string)) http.Handler

type Jobs struct {
	pool    *pgxpool.Pool
	queries *queries.Queries
	guard   Guard
	log     *slog.Logger
}

func New(pool *pgxpool.Pool, guard Guard, log *slog.Logger) *Jobs {
	return &Jobs{pool: pool, queries: queries.New(pool), guard: guard, log: log}
}

// Routes has no way to create a job: only the search will bring them.
func (j *Jobs) Routes() []servidor.Route {
	return []servidor.Route{
		{Pattern: "GET " + path, Handler: j.guard(j.list)},
		{Pattern: "GET " + path + "/{id}", Handler: j.guard(j.show)},
		{Pattern: "PUT " + path + "/{id}/seen", Handler: j.mark(j.see)},
		{Pattern: "PUT " + path + "/{id}/favorite", Handler: j.mark(j.favorite(true))},
		{Pattern: "DELETE " + path + "/{id}/favorite", Handler: j.mark(j.favorite(false))},
		{Pattern: "PUT " + path + "/{id}/discard", Handler: j.mark(j.discard)},
		{Pattern: "DELETE " + path + "/{id}/discard", Handler: j.mark(j.restore)},
		{Pattern: "PUT " + path + "/{id}/rating", Handler: j.guard(j.rate)},
		{Pattern: "DELETE " + path + "/{id}/rating", Handler: j.mark(j.clearRating)},
		{Pattern: "PUT " + path + "/{id}/application", Handler: j.mark(j.apply)},
		{Pattern: "DELETE " + path + "/{id}/application", Handler: j.mark(j.unapply)},
	}
}

type item struct {
	ID       string    `json:"id"`
	Title    string    `json:"cargo"`
	Company  string    `json:"empresa"`
	Source   string    `json:"fonte"`
	WorkMode *string   `json:"modalidade"`
	City     *string   `json:"cidade"`
	Abroad   bool      `json:"exterior"`
	Level    *string   `json:"nivel"`
	URL      string    `json:"url"`
	Unseen   bool      `json:"nova"`
	Favorite bool      `json:"favorita"`
	Rating   *int16    `json:"nota"`
	FoundAt  time.Time `json:"encontrada_em"`
}

type details struct {
	item
	Description string             `json:"descricao"`
	Salary      *string            `json:"salario"`
	PublishedAt pgtype.Timestamptz `json:"publicada_em"`
	Discarded   bool               `json:"descartada"`
	Application *link              `json:"candidatura"`
}

// link is the application that the person has for the job.
type link struct {
	ID    string `json:"id"`
	Stage string `json:"etapa"`
}

type list struct {
	Items []item `json:"itens"`
	Total int64  `json:"total"`
	More  bool   `json:"tem_mais"`
}

func toItem(row queries.ListJobsRow) item {
	return item{
		ID:       row.ID,
		Title:    row.Title,
		Company:  row.Company,
		Source:   row.Source,
		WorkMode: row.WorkMode,
		City:     row.City,
		Abroad:   row.Abroad,
		Level:    row.Level,
		URL:      row.Url,
		Unseen:   row.Unseen,
		Favorite: row.Favorite,
		Rating:   row.Rating,
		FoundAt:  row.FoundAt,
	}
}

func (j *Jobs) list(w http.ResponseWriter, r *http.Request, accountID string) {
	query, ok := request.ParseQuery(w, r)
	if !ok {
		return
	}
	filter := query.Choice("filtro", filters)
	if filter == "" {
		filter = everyJob
	}
	limit := query.Number("limite", defaultLimit, maxLimit)
	page := queries.ListJobsParams{
		AccountID:    accountID,
		AfterFoundAt: pgtype.Timestamptz{InfinityModifier: pgtype.Infinity, Valid: true},
		AfterID:      highestID,
		Filter:       filter,
		// One more than asked tells whether the list goes on.
		PageSize: int32(limit + 1),
	}
	if query.Has("depois") {
		last := query.Get("depois")
		foundAt, err := j.position(r.Context(), accountID, last)
		if errors.Is(err, pgx.ErrNoRows) {
			query.Wrong = append(query.Wrong, problem.Field{Name: "depois", Message: "Envie o id da última vaga que veio na lista."})
		} else if err != nil {
			request.Fail(w, r, j.log, err)
			return
		}
		page.AfterFoundAt, page.AfterID = pgtype.Timestamptz{Time: foundAt, Valid: true}, last
	}
	if len(query.Wrong) > 0 {
		request.RefuseFields(w, query.Wrong)
		return
	}

	total, err := j.queries.CountJobs(r.Context(), queries.CountJobsParams{AccountID: accountID, Filter: filter})
	if err != nil {
		request.Fail(w, r, j.log, err)
		return
	}
	rows, err := j.queries.ListJobs(r.Context(), page)
	if err != nil {
		request.Fail(w, r, j.log, err)
		return
	}
	more := len(rows) > limit
	if more {
		rows = rows[:limit]
	}
	items := make([]item, len(rows))
	for i, row := range rows {
		items[i] = toItem(row)
	}
	request.WriteJSON(w, http.StatusOK, list{Items: items, Total: total, More: more})
}

// position finds where the list stopped. The job may have left the list since: its place stays the same.
func (j *Jobs) position(ctx context.Context, accountID, id string) (time.Time, error) {
	if !request.IsUUID(id) {
		return time.Time{}, pgx.ErrNoRows
	}
	return j.queries.FindJobPosition(ctx, queries.FindJobPositionParams{AccountID: accountID, JobID: id})
}

// show changes nothing: reading again is always safe, and only the seen mark takes a job out of the new ones.
func (j *Jobs) show(w http.ResponseWriter, r *http.Request, accountID string) {
	id := r.PathValue("id")
	if !request.IsUUID(id) {
		request.Fail(w, r, j.log, errNotFound)
		return
	}
	row, err := j.queries.FindJob(r.Context(), queries.FindJobParams{AccountID: accountID, JobID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		err = errNotFound
	}
	if err != nil {
		request.Fail(w, r, j.log, err)
		return
	}
	var applied *link
	if row.ApplicationID != nil {
		applied = &link{*row.ApplicationID, row.Stage}
	}
	request.WriteJSON(w, http.StatusOK, details{
		item: toItem(queries.ListJobsRow{
			ID:       row.ID,
			Title:    row.Title,
			Company:  row.Company,
			Source:   row.Source,
			WorkMode: row.WorkMode,
			City:     row.City,
			Abroad:   row.Abroad,
			Level:    row.Level,
			Url:      row.Url,
			Unseen:   row.Unseen,
			Favorite: row.Favorite,
			Rating:   row.Rating,
			FoundAt:  row.FoundAt,
		}),
		Description: row.Description,
		Salary:      row.Salary,
		PublishedAt: row.PublishedAt,
		Discarded:   row.Discarded,
		Application: applied,
	})
}

// change saves a final value, never the opposite of the current one, so repeating it gives the same result.
// It returns how many rows it found: none when the job never reached this person.
type change func(ctx context.Context, accountID, id string) (int64, error)

func (j *Jobs) mark(apply change) http.Handler {
	return j.guard(func(w http.ResponseWriter, r *http.Request, accountID string) {
		j.save(w, r, accountID, apply)
	})
}

func (j *Jobs) save(w http.ResponseWriter, r *http.Request, accountID string, apply change) {
	id := r.PathValue("id")
	if !request.IsUUID(id) {
		request.Fail(w, r, j.log, errNotFound)
		return
	}
	found, err := apply(r.Context(), accountID, id)
	if err == nil && found == 0 {
		err = errNotFound
	}
	if err != nil {
		request.Fail(w, r, j.log, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (j *Jobs) see(ctx context.Context, accountID, id string) (int64, error) {
	return j.queries.MarkJobSeen(ctx, queries.MarkJobSeenParams{AccountID: accountID, JobID: id})
}

func (j *Jobs) favorite(favorite bool) change {
	return func(ctx context.Context, accountID, id string) (int64, error) {
		return j.queries.SetJobFavorite(ctx, queries.SetJobFavoriteParams{Favorite: favorite, AccountID: accountID, JobID: id})
	}
}

// discard keeps the favorite and the rating, so that restore brings the job back as it was.
func (j *Jobs) discard(ctx context.Context, accountID, id string) (int64, error) {
	return j.locked(ctx, accountID, id, func(q *queries.Queries, _ queries.LockJobRow) error {
		applied, err := q.HasJobApplication(ctx, queries.HasJobApplicationParams{AccountID: accountID, JobID: id})
		if err != nil {
			return err
		}
		if applied {
			return errApplied
		}
		_, err = q.DiscardJob(ctx, queries.DiscardJobParams{AccountID: accountID, JobID: id})
		return err
	})
}

func (j *Jobs) restore(ctx context.Context, accountID, id string) (int64, error) {
	return j.queries.RestoreJob(ctx, queries.RestoreJobParams{AccountID: accountID, JobID: id})
}

func (j *Jobs) rate(w http.ResponseWriter, r *http.Request, accountID string) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	rating, ok := request.Read[int16](body, "nota")
	if !ok || rating < lowestRating || rating > topRating {
		request.RefuseFields(w, []problem.Field{{Name: "nota", Message: fmt.Sprintf("Use um número inteiro de %d a %d.", lowestRating, topRating)}})
		return
	}
	j.save(w, r, accountID, func(ctx context.Context, accountID, id string) (int64, error) {
		return j.queries.SetJobRating(ctx, queries.SetJobRatingParams{Rating: &rating, AccountID: accountID, JobID: id})
	})
}

func (j *Jobs) clearRating(ctx context.Context, accountID, id string) (int64, error) {
	return j.queries.SetJobRating(ctx, queries.SetJobRatingParams{AccountID: accountID, JobID: id})
}
