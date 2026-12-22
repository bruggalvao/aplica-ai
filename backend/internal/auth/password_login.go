package auth

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

const (
	emailField = "email"

	// The longest address an email server accepts.
	maxEmailBytes = 254
)

// The same answer for a wrong password and for an email without account, so nobody learns which emails have one.
var errWrongCredentials = request.Refusal{
	Status: http.StatusUnauthorized,
	Code:   problem.WrongCredentials,
	Detail: "E-mail ou senha incorretos.",
}

// passwordLogin logs in with email and password. The Discord login is in login.go until APAI-11.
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
	release, free := a.hashing.take()
	if !free {
		refuseBusy(w)
		return
	}
	found, matches, err := a.checkPassword(r.Context(), email, password)
	release() // the slot is for the calculation only, not for saving the session
	if err != nil {
		request.Fail(w, r, a.log, err)
		return
	}
	if !matches {
		request.Fail(w, r, a.log, errWrongCredentials)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), saveTimeout)
	defer cancel()
	previous, _ := a.cookies.get(r, sessionCookie)
	var token string
	err = pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		token, err = startSession(ctx, a.queries.WithTx(tx), found.ID, r.UserAgent(), previous)
		return err
	})
	if err != nil {
		request.Fail(w, r, a.log, err)
		return
	}
	// Only after the commit, so that the browser never holds a session that was rolled back.
	a.cookies.set(w, sessionCookie, token, sessionLifetime)
	request.WriteJSON(w, http.StatusOK, emailAccount(found.ID, email, found.Owner, found.CreatedAt))
}

// readCredentials does not judge the password: the rule about length is for choosing one.
func readCredentials(body request.Fields) (email, password string, wrong []problem.Field) {
	email, _ = request.Read[string](body, emailField)
	switch email = normalizeEmail(email); {
	case email == "":
		wrong = append(wrong, problem.Field{Name: emailField, Message: "Escreva o seu e-mail."})
	// PostgreSQL refuses text with a NUL.
	case len(email) > maxEmailBytes || strings.ContainsRune(email, 0):
		wrong = append(wrong, problem.Field{Name: emailField, Message: "Este e-mail não é válido."})
	}
	password, _ = request.Read[string](body, passwordField)
	if password == "" {
		wrong = append(wrong, problem.Field{Name: passwordField, Message: "Escreva a sua senha."})
	}
	return email, password, wrong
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
	matches, err := passwordMatches(found.PasswordHash, password)
	return found, matches && known, err
}
