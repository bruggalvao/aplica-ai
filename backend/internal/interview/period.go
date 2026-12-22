package interview

import (
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

const (
	defaultLimit = 100
	longestDays  = 366
	dayMillis    = int64(24 * time.Hour / time.Millisecond)
)

// The instants of a period fit in PostgreSQL, and their difference fits in an int64.
var (
	earliestInstant = time.Date(1, time.January, 1, 0, 0, 0, 0, time.UTC).UnixMilli()
	latestInstant   = time.Date(9999, time.December, 31, 23, 59, 59, 999e6, time.UTC).UnixMilli()
)

// afterCount runs between the two reads of a period. It does nothing, except in a test that writes there.
var afterCount = func() {}

// instant reads a period's end, refusing one PostgreSQL cannot hold.
func instant(query *request.Query, name string) (int64, bool) {
	value, ok := query.Millis(name)
	if ok && (value < earliestInstant || value > latestInstant) {
		query.Wrong = append(query.Wrong, problem.Field{Name: name, Message: "Envie um instante entre os anos 1 e 9999."})
		return 0, false
	}
	return value, ok
}

func (i *Interviews) inPeriod(w http.ResponseWriter, r *http.Request, accountID string) {
	query, ok := request.ParseQuery(w, r)
	if !ok {
		return
	}
	since, sinceOK := instant(query, "de")
	until, untilOK := instant(query, "ate")
	if sinceOK && untilOK {
		switch length := until - since; {
		case length <= 0:
			query.Wrong = append(query.Wrong, problem.Field{Name: "ate", Message: "Use um instante depois de de."})
		case length > longestDays*dayMillis:
			query.Wrong = append(query.Wrong, problem.Field{Name: "ate", Message: "O período vai até 366 dias."})
		}
	}
	includeCancelled := query.Bool("incluirCanceladas")
	page := query.Number("pagina", 1, request.MaxPage)
	limit := query.Number("limite", defaultLimit, request.MaxLimit)
	if len(query.Wrong) > 0 {
		request.Refuse(w, query.Wrong...)
		return
	}

	ctx := r.Context()
	earliest := time.UnixMilli(since).Add(-maxMinutes * time.Minute)
	var (
		total int64
		rows  []queries.ListInterviewsInPeriodRow
	)
	// Both reads see the same moment of the database, so the page always agrees with the total.
	sameMoment := pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
	err := pgx.BeginTxFunc(ctx, i.pool, sameMoment, func(tx pgx.Tx) error {
		q := i.queries.WithTx(tx)
		var err error
		total, err = q.CountInterviewsInPeriod(ctx, queries.CountInterviewsInPeriodParams{
			AccountID:        accountID,
			Until:            time.UnixMilli(until),
			EarliestStart:    earliest,
			Since:            time.UnixMilli(since),
			IncludeCancelled: includeCancelled,
		})
		if err != nil {
			return err
		}
		afterCount()
		rows, err = q.ListInterviewsInPeriod(ctx, queries.ListInterviewsInPeriodParams{
			AccountID:        accountID,
			Until:            time.UnixMilli(until),
			EarliestStart:    earliest,
			Since:            time.UnixMilli(since),
			IncludeCancelled: includeCancelled,
			Skipped:          int32((page - 1) * limit),
			PageSize:         int32(limit),
		})
		return err
	})
	if err != nil {
		i.fail(w, r, err)
		return
	}
	items := make([]response, len(rows))
	for n, row := range rows {
		items[n] = toResponse(queries.FindInterviewRow(row))
	}
	request.WriteJSON(w, http.StatusOK, request.NewPage(items, page, limit, total))
}
