package job

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/application"
	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

// apply creates the application with a copy of the job. The latest word of the person wins, so it also undoes a discard.
func (j *Jobs) apply(ctx context.Context, accountID, id string) (int64, error) {
	return j.locked(ctx, accountID, id, func(q *queries.Queries, job queries.LockJobRow) error {
		sentAt := request.Now()
		applicationID, err := q.ApplyToJob(ctx, queries.ApplyToJobParams{
			AccountID:  accountID,
			SearchText: application.Searchable(job.Company + " " + job.Title),
			SentAt:     sentAt,
			JobID:      id,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		err = q.AddStage(ctx, queries.AddStageParams{ApplicationID: applicationID, Position: 1, Stage: application.FirstStage, EnteredAt: sentAt})
		if err != nil {
			return err
		}
		_, err = q.RestoreJob(ctx, queries.RestoreJobParams{AccountID: accountID, JobID: id})
		return err
	})
}

// unapply is for a mark made by mistake: the application goes away, and the job returns to the list with its marks.
func (j *Jobs) unapply(ctx context.Context, accountID, id string) (int64, error) {
	return j.locked(ctx, accountID, id, func(q *queries.Queries, _ queries.LockJobRow) error {
		return q.DeleteJobApplication(ctx, queries.DeleteJobApplicationParams{AccountID: accountID, JobID: id})
	})
}

// locked runs one change at a time for each person and job, so a job never ends both discarded and applied to.
func (j *Jobs) locked(ctx context.Context, accountID, id string, do func(*queries.Queries, queries.LockJobRow) error) (found int64, err error) {
	err = pgx.BeginFunc(ctx, j.pool, func(tx pgx.Tx) error {
		q := j.queries.WithTx(tx)
		job, err := q.LockJob(ctx, queries.LockJobParams{AccountID: accountID, JobID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		found = 1
		return do(q, job)
	})
	return found, err
}
