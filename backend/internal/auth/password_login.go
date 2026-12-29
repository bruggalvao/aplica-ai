package auth

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/emailaddress"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

const emailField = "email"

var missingCurrentPassword = problem.Field{Name: passwordField, Message: "Escreva a sua senha."}

// The same answer for a wrong password and for an email without account, so nobody learns which emails have one.
var errWrongCredentials = request.Refusal{
	Status: http.StatusUnauthorized,
	Code:   problem.WrongCredentials,
	Detail: "E-mail ou senha incorretos.",
}

var errAccessBlocked = request.Refusal{
	Status: http.StatusForbidden,
	Code:   problem.AccessBlocked,
	Detail: "Seu acesso está bloqueado. Para voltar, fale com quem convidou você.",
}

// passwordLogin logs in with email and password.
func (a *Auth) passwordLogin(w http.ResponseWriter, r *http.Request) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	email, password, wrong := readCredentials(body)
	if len(wrong) > 0 {
		request.RefuseFields(w, wrong)
		return
	}
	origin := a.origin(r)
	release, free := a.hashing.take(origin)
	if !free {
		refuseBusy(w)
		return
	}
	defer release()
	// One deadline for everything that happens with the slot taken.
	checking, stop := context.WithTimeout(r.Context(), saveTimeout)
	defer stop()
	attempt, wait, err := a.reserveOrigin(checking, loginLimit, origin)
	if err != nil {
		request.Fail(w, r, a.log, err)
		return
	}
	if wait > 0 {
		tooMany(w, wait, blockedPasswordLogin)
		return
	}
	defer a.settle(r.Context(), attempt)
	found, matches, wait, err := a.attemptPassword(checking, release, email, password)
	if err != nil {
		request.Fail(w, r, a.log, err)
		return
	}
	if wait > 0 {
		// Still a mistake of the origin, or trying blocked emails would cost it nothing.
		attempt.mistake = true
		tooMany(w, wait, blockedPasswordLogin)
		return
	}
	if !matches {
		a.failAttempt(w, r, attempt, errWrongCredentials)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), saveTimeout)
	defer cancel()
	previous, _ := a.cookies.get(r, sessionCookie)
	var token string
	var blocked, changed bool
	err = pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		hash := emailHash(email)
		if err := lockEmail(ctx, q, hash); err != nil {
			return err
		}
		account, err := q.LockLoginAccount(ctx, found.ID)
		// The account was deleted after the password was checked.
		if errors.Is(err, pgx.ErrNoRows) {
			return errWrongCredentials
		}
		if err != nil {
			return err
		}
		// The password changed after it was checked. The change erased the errors, this attempt among them.
		if changed = account.PasswordHash != found.PasswordHash; changed {
			return q.AddLoginFailure(ctx, hash)
		}
		if err := q.DeleteLoginFailures(ctx, hash); err != nil {
			return err
		}
		// Not an error here: the transaction must commit, so that the right password erases the errors.
		if blocked = account.Blocked; blocked {
			return nil
		}
		token, err = startSession(ctx, q, found.ID, r.UserAgent(), previous)
		return err
	})
	if err != nil {
		a.failAttempt(w, r, attempt, err)
		return
	}
	if changed {
		a.failAttempt(w, r, attempt, errWrongCredentials)
		return
	}
	if blocked {
		request.Fail(w, r, a.log, errAccessBlocked)
		return
	}
	// Only after the commit, so that the browser never holds a session that was rolled back.
	a.cookies.set(w, sessionCookie, token, sessionLifetime)
	request.WriteJSON(w, http.StatusOK, newAccountResponse(found.ID, email, found.Owner, found.CreatedAt))
}

// readCredentials does not judge the password: the rule about length is for choosing one.
func readCredentials(body request.Fields) (email, password string, wrong []problem.Field) {
	email, _ = request.Read[string](body, emailField)
	switch email = normalizeEmail(email); {
	case email == "":
		wrong = append(wrong, problem.Field{Name: emailField, Message: "Escreva o seu e-mail."})
	// PostgreSQL refuses text with a NUL.
	case len(email) > emailaddress.MaxBytes || strings.ContainsRune(email, 0):
		wrong = append(wrong, problem.Field{Name: emailField, Message: "Este e-mail não é válido."})
	}
	password, _ = request.Read[string](body, passwordField)
	if password == "" {
		wrong = append(wrong, missingCurrentPassword)
	}
	return email, password, wrong
}

// attemptPassword counts the attempt and then checks the password. It frees the calculation slot of the caller,
// which a slow database does not hold for more than saveTimeout.
func (a *Auth) attemptPassword(ctx context.Context, release func(), email, password string) (
	found queries.FindPasswordAccountRow, matches bool, wait time.Duration, err error,
) {
	defer release()
	ctx, cancel := context.WithTimeout(ctx, saveTimeout)
	defer cancel()
	wait, err = a.reserveAttempt(ctx, email)
	if err != nil || wait > 0 {
		return found, false, wait, err
	}
	found, matches, err = a.checkPassword(ctx, email, password)
	return found, matches, 0, err
}

// checkPassword computes even for an email without account, so that the time it takes tells nothing either.
func (a *Auth) checkPassword(ctx context.Context, email, password string) (queries.FindPasswordAccountRow, bool, error) {
	found, err := a.queries.FindPasswordAccount(ctx, email)
	known := err == nil
	if errors.Is(err, pgx.ErrNoRows) {
		found.PasswordHash, err = noPassword, nil
	}
	if err != nil {
		return found, false, err
	}
	matches, err := a.verify(found.PasswordHash, password)
	return found, matches && known, err
}
