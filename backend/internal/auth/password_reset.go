package auth

import (
	"context"
	"crypto/subtle"
	"errors"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

const (
	linkField     = "link"
	resetLifetime = time.Hour
)

// The same answer for a used, replaced, expired and invented link, so nobody learns which ones existed.
var errDeadLink = request.Refusal{
	Status: http.StatusGone,
	Code:   problem.LinkInvalid,
	Detail: "Este link não vale mais.",
}

var errResetOwner = request.Refusal{
	Status: http.StatusConflict,
	Code:   problem.Conflict,
	Detail: "Para a sua conta, use o código de emergência do servidor.",
}

var errResetBlocked = request.Refusal{
	Status: http.StatusConflict,
	Code:   problem.Conflict,
	Detail: "Desbloqueie a pessoa antes de gerar o link.",
}

var missingLink = problem.Field{Name: linkField, Message: "Envie o código que veio no link."}

// passwordResetResponse is the only answer that carries the link: the database keeps just its hash.
type passwordResetResponse struct {
	Link      string    `json:"link"`
	ExpiresAt time.Time `json:"expira_em"`
}

// passwordChange is whose password the value after "#nova-senha/" changes.
type passwordChange struct {
	accountID string
	email     string
	valueHash []byte
	// emergency says the value is the code of the server configuration, not a link.
	emergency bool
}

// createPasswordReset makes the link that the owner sends by hand to a guest who forgot the password.
func (a *Auth) createPasswordReset(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !uuidPattern.MatchString(id) {
		request.Fail(w, r, a.log, errNotListed)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), saveTimeout)
	defer cancel()
	token := newToken()
	expiresAt, err := a.savePasswordReset(ctx, id, token)
	if err != nil {
		request.Fail(w, r, a.log, err)
		return
	}
	a.log.InfoContext(r.Context(), "link de nova senha gerado", "dono", current(r.Context()).AccountID, "conta", id)
	// The code goes after "#", which the browser never sends to a server.
	request.WriteJSON(w, http.StatusCreated, passwordResetResponse{
		Link:      a.portal.Scheme + "://" + a.portal.Host + "/#nova-senha/" + token,
		ExpiresAt: expiresAt.UTC(),
	})
}

// savePasswordReset keeps only the hash of the token. A new link for the same account ends the one before.
func (a *Auth) savePasswordReset(ctx context.Context, accountID, token string) (time.Time, error) {
	var expiresAt time.Time
	err := pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		// The lock stays until the link is saved, so that a block cannot arrive in between and leave it alive.
		account, err := q.LockAccountForReset(ctx, accountID)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return errNotListed
		case err != nil:
			return err
		case account.Owner:
			return errResetOwner
		case account.Blocked:
			return errResetBlocked
		}
		expiresAt, err = q.SavePasswordReset(ctx, queries.SavePasswordResetParams{
			AccountID: accountID, TokenHash: hashToken(token), LifetimeSeconds: resetLifetime.Seconds(),
		})
		return err
	})
	return expiresAt, err
}

// findPasswordChange answers errDeadLink for a value that opens nothing. It spends nothing.
func (a *Auth) findPasswordChange(ctx context.Context, value string) (passwordChange, error) {
	change := passwordChange{valueHash: hashToken(value)}
	var err error
	// Comparing the hashes in constant time tells nothing about how close a guess of the code was.
	if subtle.ConstantTimeCompare(change.valueHash, a.passwordCodeHash) == 1 {
		change.emergency = true
		var owner queries.FindEmergencyAccountRow
		owner, err = a.queries.FindEmergencyAccount(ctx, change.valueHash)
		change.accountID, change.email = owner.ID, owner.Email
	} else {
		var account queries.FindPasswordResetRow
		account, err = a.queries.FindPasswordReset(ctx, change.valueHash)
		change.accountID, change.email = account.ID, account.Email
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return change, errDeadLink
	}
	return change, err
}

// failPasswordChange counts a dead code against the address that sent it, and answers.
func (a *Auth) failPasswordChange(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, errDeadLink) {
		a.resetAttempts.fail(a.origin(r))
	}
	request.Fail(w, r, a.log, err)
}

// changePassword sets the new password of whoever holds a live link. It opens no session: the person logs in.
func (a *Auth) changePassword(w http.ResponseWriter, r *http.Request) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	value, hasValue := request.Read[string](body, linkField)
	password, hasPassword := request.Read[string](body, passwordField)
	var wrong []problem.Field
	if !hasValue {
		wrong = append(wrong, missingLink)
	}
	if !hasPassword {
		wrong = append(wrong, missingPassword)
	}
	if len(wrong) > 0 {
		request.RefuseFields(w, wrong)
		return
	}

	// The link is checked first, so that a dead one costs no password hashing.
	change, err := a.findPasswordChange(r.Context(), value)
	if err != nil {
		a.failPasswordChange(w, r, err)
		return
	}
	if message := passwordProblem(password); message != "" {
		request.RefuseFields(w, []problem.Field{{Name: passwordField, Message: message}})
		return
	}
	hash, free := a.newPasswordHash(password)
	if !free {
		refuseBusy(w)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), saveTimeout)
	defer cancel()
	if err := a.savePassword(ctx, change, hash); err != nil {
		a.failPasswordChange(w, r, err)
		return
	}
	if change.emergency {
		a.log.WarnContext(r.Context(), "a senha do dono foi trocada com o código de emergência", "conta", change.accountID)
	}
	w.WriteHeader(http.StatusNoContent)
}

// savePassword changes the password, spends the link and ends every session of the account, all or nothing.
func (a *Auth) savePassword(ctx context.Context, change passwordChange, passwordHash string) error {
	return pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		// The lock of the login, taken first in both: a login with the old password waits for this change, or
		// finishes before it and has its session ended here.
		email := emailHash(change.email)
		if err := lockEmail(ctx, q, email); err != nil {
			return err
		}
		if err := spend(ctx, q, change, passwordHash); err != nil {
			return err
		}
		if err := q.DeleteAccountSessions(ctx, change.accountID); err != nil {
			return err
		}
		return q.DeleteLoginFailures(ctx, email)
	})
}

// spend writes the password only while the link, or the emergency code, was not used by anyone else.
func spend(ctx context.Context, q *queries.Queries, change passwordChange, passwordHash string) error {
	if change.emergency {
		changed, err := q.SetPasswordWithEmergencyCode(ctx, queries.SetPasswordWithEmergencyCodeParams{
			ID: change.accountID, PasswordHash: passwordHash, CodeHash: change.valueHash,
		})
		if err != nil {
			return err
		}
		if changed == 0 {
			return errDeadLink
		}
		return q.DeletePasswordReset(ctx, change.accountID)
	}
	// The account first and the link second, the order that generating and blocking lock them in too.
	changed, err := q.SetPassword(ctx, queries.SetPasswordParams{ID: change.accountID, PasswordHash: passwordHash})
	if err != nil {
		return err
	}
	if changed == 0 {
		return errDeadLink
	}
	used, err := q.UsePasswordReset(ctx, queries.UsePasswordResetParams{
		AccountID: change.accountID, TokenHash: change.valueHash,
	})
	if err != nil {
		return err
	}
	if used == 0 {
		return errDeadLink
	}
	return nil
}
