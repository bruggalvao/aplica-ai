package application

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

// edit changes the row it receives, or the history, and reports whether anything changed.
type edit func(ctx context.Context, q *queries.Queries, row *queries.FindApplicationRow, at time.Time) (changed bool, err error)

// change keeps the application locked from reading to saving, so two requests never work on the same state.
func (a *Applications) change(w http.ResponseWriter, r *http.Request, accountID string, apply edit) {
	ctx, id := r.Context(), r.PathValue("id")
	if !request.IsUUID(id) {
		a.fail(w, r, errNotFound)
		return
	}
	var row queries.FindApplicationRow
	err := pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		if err := q.LockApplication(ctx, queries.LockApplicationParams{ID: id, AccountID: accountID}); err != nil {
			return err
		}
		var err error
		if row, err = find(ctx, q, id, accountID); err != nil {
			return err
		}
		at := request.NextUpdate(row.UpdatedAt)
		changed, err := apply(ctx, q, &row, at)
		if err != nil || !changed {
			return err
		}
		if err := q.UpdateApplication(ctx, queries.UpdateApplicationParams{
			ID: id, AccountID: accountID, Notes: row.Notes, Archived: row.Archived, UpdatedAt: at,
		}); err != nil {
			return err
		}
		row, err = find(ctx, q, id, accountID)
		return err
	})
	if err != nil {
		a.fail(w, r, err)
		return
	}
	request.WriteJSON(w, http.StatusOK, toResponse(row))
}

// readSeen returns the version of the application that the person was looking at.
func readSeen(body request.Fields, wrong *[]problem.Field) int64 {
	seen, ok := request.Read[int64](body, "atualizadaEm")
	if !ok {
		*wrong = append(*wrong, problem.Field{Name: "atualizadaEm", Message: "Envie a data que veio na candidatura, em milissegundos."})
	}
	return seen
}

func (a *Applications) changeStage(w http.ResponseWriter, r *http.Request, accountID string) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	var wrong []problem.Field
	target, _ := request.Read[string](body, "etapa")
	if !slices.Contains(stages, target) {
		wrong = append(wrong, request.OneOf("etapa", stages))
	}
	seen := readSeen(body, &wrong)
	if len(wrong) > 0 {
		request.RefuseFields(w, wrong)
		return
	}
	a.change(w, r, accountID, func(ctx context.Context, q *queries.Queries, row *queries.FindApplicationRow, at time.Time) (bool, error) {
		if row.UpdatedAt.UnixMilli() != seen {
			return false, errStale
		}
		last := len(row.Stages)
		if row.Stages[last-1] == target {
			return false, nil
		}
		return true, q.AddStage(ctx, queries.AddStageParams{ApplicationID: row.ID, Position: int32(last + 1), Stage: target, EnteredAt: at})
	})
}

func (a *Applications) writeNotes(w http.ResponseWriter, r *http.Request, accountID string) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	var wrong []problem.Field
	notes, ok := request.Read[string](body, "notas")
	// PostgreSQL text cannot hold the zero character.
	if !ok || utf8.RuneCountInString(notes) > maxNotes || strings.ContainsRune(notes, 0) {
		wrong = append(wrong, problem.Field{Name: "notas", Message: fmt.Sprintf("Escreva um texto de até %d caracteres.", maxNotes)})
	}
	seen := readSeen(body, &wrong)
	if len(wrong) > 0 {
		request.RefuseFields(w, wrong)
		return
	}
	a.change(w, r, accountID, func(_ context.Context, _ *queries.Queries, row *queries.FindApplicationRow, _ time.Time) (bool, error) {
		if row.UpdatedAt.UnixMilli() != seen {
			return false, errStale
		}
		row.Notes = notes
		return true, nil
	})
}

func (a *Applications) archive(w http.ResponseWriter, r *http.Request, accountID string) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	archived, ok := request.Read[bool](body, "arquivada")
	if !ok {
		request.RefuseFields(w, []problem.Field{{Name: "arquivada", Message: "Use true para arquivar ou false para voltar à lista."}})
		return
	}
	a.change(w, r, accountID, func(_ context.Context, _ *queries.Queries, row *queries.FindApplicationRow, _ time.Time) (bool, error) {
		changed := row.Archived != archived
		row.Archived = archived
		return changed, nil
	})
}

func (a *Applications) undoStage(w http.ResponseWriter, r *http.Request, accountID string) {
	a.change(w, r, accountID, func(ctx context.Context, q *queries.Queries, row *queries.FindApplicationRow, _ time.Time) (bool, error) {
		entered, err := strconv.ParseInt(r.PathValue("em"), 10, 64)
		if err != nil {
			return false, errStageNotFound
		}
		index := slices.IndexFunc(row.Entered, func(at time.Time) bool { return at.UnixMilli() == entered })
		last := len(row.Entered) - 1
		switch {
		case index < 0:
			return false, errStageNotFound
		case index == 0:
			return false, errFirstStage
		case index != last:
			return false, errNotLastStage
		}
		return true, q.RemoveStage(ctx, queries.RemoveStageParams{ApplicationID: row.ID, Position: int32(last + 1)})
	})
}
