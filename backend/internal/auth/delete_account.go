package auth

import (
	"context"
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

var errDeleteOwner = request.Refusal{
	Status: http.StatusConflict,
	Code:   problem.Conflict,
	Detail: "A conta do dono não pode ser excluída.",
}

// errAccountMoved says that the account checked is not there anymore: it was deleted or blocked, or its password
// changed. Each of them has already ended the session of who is asking.
var errAccountMoved = errors.New("the account changed after the password was checked")

// deleteAccount erases the account of who is asking, with everything that is theirs, after the current password.
func (a *Auth) deleteAccount(w http.ResponseWriter, r *http.Request) {
	session := current(r.Context())
	if session.Owner {
		request.Fail(w, r, a.log, errDeleteOwner)
		return
	}
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	password, _ := request.Read[string](body, passwordField)
	if password == "" {
		request.RefuseFields(w, []problem.Field{missingCurrentPassword})
		return
	}
	release, free := a.hashing.take(a.origin(r))
	if !free {
		refuseBusy(w)
		return
	}
	// The count of the login, so that a session left open gives no more guesses than the login does.
	found, matches, wait, err := a.attemptPassword(r.Context(), release, session.Email, password)
	if err != nil {
		request.Fail(w, r, a.log, err)
		return
	}
	if wait > 0 {
		tooMany(w, wait, blockedPasswordLogin)
		return
	}
	if found.ID != session.AccountID {
		a.forgetAttempt(w, r, session.Email, found.ID)
		return
	}
	if !matches {
		// Not 401, which tells the portal that the session ended.
		request.RefuseFields(w, []problem.Field{{Name: passwordField, Message: "Senha incorreta."}})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), saveTimeout)
	defer cancel()
	err = a.eraseAccount(ctx, session.Email, queries.DeleteAccountParams{ID: found.ID, PasswordHash: found.PasswordHash})
	if errors.Is(err, errAccountMoved) {
		refuseSession(w)
		return
	}
	if err != nil {
		request.Fail(w, r, a.log, err)
		return
	}
	a.log.InfoContext(r.Context(), "conta excluída", "conta", found.ID)
	// Only after the commit: if nothing was erased, the person is still logged in.
	a.cookies.clear(w, sessionCookie)
	w.WriteHeader(http.StatusNoContent)
}

// forgetAttempt answers who asked again after the account was gone. The attempt was counted for an email that has
// no account, and nothing of a deleted person may stay. When the email has a new account, the count is of that one.
func (a *Auth) forgetAttempt(w http.ResponseWriter, r *http.Request, email, newAccountID string) {
	if newAccountID == "" {
		if err := a.queries.DeleteLoginFailures(r.Context(), emailHash(email)); err != nil {
			request.Fail(w, r, a.log, err)
			return
		}
	}
	refuseSession(w)
}

// eraseAccount deletes the account that was checked, or nothing. The tables with the account id go in cascade.
func (a *Auth) eraseAccount(ctx context.Context, email string, checked queries.DeleteAccountParams) error {
	return pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		// The lock of the login, taken first as in the others: a login that is being saved ends here too.
		hash := emailHash(email)
		if err := lockEmail(ctx, q, hash); err != nil {
			return err
		}
		deleted, err := q.DeleteAccount(ctx, checked)
		if err != nil {
			return err
		}
		if deleted == 0 {
			return errAccountMoved
		}
		// These two know the person by the email, and no cascade reaches them.
		if err := q.DeleteInvitesOf(ctx, email); err != nil {
			return err
		}
		return q.DeleteLoginFailures(ctx, hash)
	})
}
