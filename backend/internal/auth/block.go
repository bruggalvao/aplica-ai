package auth

import (
	"context"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

var errNotListed = request.Refusal{
	Status: http.StatusNotFound,
	Code:   problem.NotFound,
	Detail: "Esta pessoa não está na lista.",
}

var errBlockOwner = request.Refusal{
	Status: http.StatusConflict,
	Code:   problem.Conflict,
	Detail: "O dono do app não pode ser bloqueado.",
}

// blockGuest marks the account, ends all its sessions and erases its new password link, or does none of it.
func (a *Auth) blockGuest(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	// Only the owner gets here, so their own id is the one of the owner.
	if strings.EqualFold(id, current(r.Context()).AccountID) {
		request.Fail(w, r, a.log, errBlockOwner)
		return
	}
	if !uuidPattern.MatchString(id) {
		request.Fail(w, r, a.log, errNotListed)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), saveTimeout)
	defer cancel()
	err := pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		marked, err := q.BlockAccount(ctx, id)
		if err != nil {
			return err
		}
		if marked == 0 {
			return errNotListed
		}
		if err := q.DeleteAccountSessions(ctx, id); err != nil {
			return err
		}
		return q.DeletePasswordReset(ctx, id)
	})
	if err != nil {
		request.Fail(w, r, a.log, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// unblockGuest only erases the mark: the sessions that the block ended are gone for good.
func (a *Auth) unblockGuest(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var found int64
	if uuidPattern.MatchString(id) {
		var err error
		found, err = a.queries.UnblockAccount(r.Context(), id)
		if err != nil {
			a.fail(w, r, err)
			return
		}
	}
	if found == 0 {
		request.Fail(w, r, a.log, errNotListed)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
