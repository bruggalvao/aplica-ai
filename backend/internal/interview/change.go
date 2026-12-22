package interview

import (
	"context"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

var (
	errStale     = request.Refusal{Status: http.StatusConflict, Code: problem.Conflict, Detail: "Esta entrevista mudou depois que você abriu. Recarregue para ver como ela está."}
	errCancelled = request.Refusal{Status: http.StatusConflict, Code: problem.Conflict, Detail: "Esta entrevista está cancelada. Desfaça o cancelamento antes de remarcar."}
)

// edit saves its change at the given time and reports whether it changed anything.
type edit func(ctx context.Context, q *queries.Queries, row queries.FindInterviewRow, at time.Time) (changed bool, err error)

// change keeps the interview locked from reading to saving, so two requests never work on the same state.
// A request made from an older version of the interview changes nothing.
func (i *Interviews) change(w http.ResponseWriter, r *http.Request, accountID string, seen int64, apply edit) {
	ctx, id := r.Context(), r.PathValue("id")
	if !request.IsUUID(id) {
		i.fail(w, r, errNotFound)
		return
	}
	var row queries.FindInterviewRow
	err := pgx.BeginFunc(ctx, i.pool, func(tx pgx.Tx) error {
		q := i.queries.WithTx(tx)
		if err := q.LockInterview(ctx, queries.LockInterviewParams{ID: id, AccountID: accountID}); err != nil {
			return err
		}
		var err error
		if row, err = find(ctx, q, id, accountID); err != nil {
			return err
		}
		if row.UpdatedAt.UnixMilli() != seen {
			return errStale
		}
		changed, err := apply(ctx, q, row, request.NextUpdate(row.UpdatedAt))
		if err != nil || !changed {
			return err
		}
		row, err = find(ctx, q, id, accountID)
		return err
	})
	if err != nil {
		i.fail(w, r, err)
		return
	}
	request.WriteJSON(w, http.StatusOK, toResponse(row))
}

// readSeen returns the version of the interview that the person was looking at.
func readSeen(body request.Fields, wrong []problem.Field) (int64, []problem.Field) {
	seen, ok := request.Read[int64](body, "atualizadaEm")
	if !ok {
		wrong = append(wrong, problem.Field{Name: "atualizadaEm", Message: "Envie a data que veio na entrevista, em milissegundos."})
	}
	return seen, wrong
}

// reschedule ignores candidaturaId: an interview stays with the application it was made for.
func (i *Interviews) reschedule(w http.ResponseWriter, r *http.Request, accountID string) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	next, wrong := readSchedule(body, nil)
	seen, wrong := readSeen(body, wrong)
	if len(wrong) > 0 {
		request.RefuseFields(w, wrong)
		return
	}
	i.change(w, r, accountID, seen, func(ctx context.Context, q *queries.Queries, row queries.FindInterviewRow, at time.Time) (bool, error) {
		if row.Cancelled {
			return false, errCancelled
		}
		same := row.Title == next.title && row.StartsAt.UnixMilli() == next.startsAt.UnixMilli() &&
			row.Minutes == next.minutes && row.TimeZone == next.timeZone
		if same {
			return false, nil
		}
		return true, q.RescheduleInterview(ctx, queries.RescheduleInterviewParams{
			ID: row.ID, AccountID: accountID, Title: next.title, StartsAt: next.startsAt,
			Minutes: next.minutes, TimeZone: next.timeZone, UpdatedAt: at,
		})
	})
}

func (i *Interviews) cancel(w http.ResponseWriter, r *http.Request, accountID string) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	var wrong []problem.Field
	cancelled, ok := request.Read[bool](body, "cancelada")
	if !ok {
		wrong = append(wrong, problem.Field{Name: "cancelada", Message: "Use true para cancelar ou false para desfazer o cancelamento."})
	}
	seen, wrong := readSeen(body, wrong)
	if len(wrong) > 0 {
		request.RefuseFields(w, wrong)
		return
	}
	i.change(w, r, accountID, seen, func(ctx context.Context, q *queries.Queries, row queries.FindInterviewRow, at time.Time) (bool, error) {
		if row.Cancelled == cancelled {
			return false, nil
		}
		return true, q.CancelInterview(ctx, queries.CancelInterviewParams{ID: row.ID, AccountID: accountID, Cancelled: cancelled, UpdatedAt: at})
	})
}
