package auth

import (
	"context"
	"crypto/subtle"
	"errors"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

const (
	inviteField   = "convite"
	passwordField = "senha"

	uniqueViolation = "23505"
)

// The same answer for a used, cancelled, replaced, expired and invented link, so nobody learns which ones existed.
var errInvalidInvite = request.Refusal{
	Status: http.StatusGone,
	Code:   problem.InvalidInvite,
	Detail: "Este convite não vale mais. Peça um novo a quem convidou você.",
}

var (
	missingInvite   = problem.Field{Name: inviteField, Message: "Envie o código que veio no link."}
	missingPassword = problem.Field{Name: passwordField, Message: "Escreva uma senha."}
)

// invitation is what the value after "#convite/" opens: a pending invite, or the first access with the owner code.
type invitation struct {
	email string
	owner bool
}

type invitationResponse struct {
	Email       string `json:"email"`
	FirstAccess bool   `json:"primeiro_acesso"`
}

// normalizeEmail makes " Ana@X.com " and "ana@x.com" the same person.
func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

// findInvitation answers errInvalidInvite for a value that opens nothing. It spends nothing.
func (a *Auth) findInvitation(ctx context.Context, value string) (invitation, error) {
	// Comparing the hashes in constant time tells nothing about how close a guess of the code was.
	if subtle.ConstantTimeCompare(hashToken(value), a.ownerCodeHash) == 1 {
		taken, err := a.queries.HasOwner(ctx)
		if err != nil {
			return invitation{}, err
		}
		if taken {
			return invitation{}, errInvalidInvite
		}
		return invitation{email: a.ownerEmail, owner: true}, nil
	}
	email, err := a.queries.FindLiveInvite(ctx, hashToken(value))
	if errors.Is(err, pgx.ErrNoRows) {
		return invitation{}, errInvalidInvite
	}
	if err != nil {
		return invitation{}, err
	}
	return invitation{email: normalizeEmail(email)}, nil
}

// failInvite counts a dead link against the address that sent it, and answers. A link that works never resets
// the count: whoever holds one could otherwise guess forever.
func (a *Auth) failInvite(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, errInvalidInvite) {
		a.inviteAttempts.fail(a.origin(r))
	}
	request.Fail(w, r, a.log, err)
}

// checkInvite shows who the link is for. The value comes in the body, so that no address log keeps it.
func (a *Auth) checkInvite(w http.ResponseWriter, r *http.Request) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	value, ok := request.Read[string](body, inviteField)
	if !ok {
		request.RefuseFields(w, []problem.Field{missingInvite})
		return
	}
	found, err := a.findInvitation(r.Context(), value)
	if err != nil {
		a.failInvite(w, r, err)
		return
	}
	request.WriteJSON(w, http.StatusOK, invitationResponse{Email: found.email, FirstAccess: found.owner})
}

func (a *Auth) createAccount(w http.ResponseWriter, r *http.Request) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	value, hasValue := request.Read[string](body, inviteField)
	password, hasPassword := request.Read[string](body, passwordField)
	var wrong []problem.Field
	if !hasValue {
		wrong = append(wrong, missingInvite)
	}
	if !hasPassword {
		wrong = append(wrong, missingPassword)
	}
	if len(wrong) > 0 {
		request.RefuseFields(w, wrong)
		return
	}

	// The link is checked first, so that a dead one costs no password hashing.
	found, err := a.findInvitation(r.Context(), value)
	if err != nil {
		a.failInvite(w, r, err)
		return
	}
	if message := passwordProblem(password); message != "" {
		request.RefuseFields(w, []problem.Field{{Name: passwordField, Message: message}})
		return
	}
	// Hashing is slow on purpose, so it happens before the transaction holds any row.
	hash, free := a.newPasswordHash(password)
	if !free {
		refuseBusy(w)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), saveTimeout)
	defer cancel()
	previous, _ := a.cookies.get(r, sessionCookie)
	account, token, err := a.saveAccount(ctx, found, value, hash, r.UserAgent(), previous)
	if err != nil {
		a.failInvite(w, r, err)
		return
	}
	// Only after the commit, so that the browser never holds a session that was rolled back.
	a.cookies.set(w, sessionCookie, token, sessionLifetime)
	request.WriteJSON(w, http.StatusCreated, account)
}

// refuseBusy comes before anything is spent, so the same request works a moment later.
func refuseBusy(w http.ResponseWriter) {
	w.Header().Set("Retry-After", "1")
	problem.Write(w, http.StatusTooManyRequests, problem.TooManyAttempts, "Muitos pedidos ao mesmo tempo. Espere alguns segundos e tente de novo.")
}

// saveAccount spends the invite, creates the account and logs it in, all or nothing.
func (a *Auth) saveAccount(ctx context.Context, found invitation, value, hash, userAgent, previousToken string) (accountResponse, string, error) {
	var account accountResponse
	var token string
	err := pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		// The owner code has no row to spend: the database allows only one owner.
		if !found.owner {
			if _, err := q.UseInvite(ctx, hashToken(value)); errors.Is(err, pgx.ErrNoRows) {
				return errInvalidInvite
			} else if err != nil {
				return err
			}
		}
		created, err := q.CreateAccount(ctx, queries.CreateAccountParams{Email: found.email, PasswordHash: hash, Owner: found.owner})
		// Another request became the owner first, or the email already has an account.
		if refused, ok := errors.AsType[*pgconn.PgError](err); ok && refused.Code == uniqueViolation {
			return errInvalidInvite
		}
		if err != nil {
			return err
		}
		account = accountResponse{ID: created.ID, Username: found.email, Name: found.email, CreatedAt: created.CreatedAt.UTC()}
		token, err = startSession(ctx, q, created.ID, userAgent, previousToken)
		return err
	})
	return account, token, err
}
