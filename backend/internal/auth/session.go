package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/discord"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
)

const (
	maxUserAgent = 300
	// A session with this much left, or less, is due to start its lifetime again.
	renewBelow = sessionLifetime - sessionRenewInterval
)

type sessionKey struct{}

// current returns who is asking. It only works behind requireSession.
func current(ctx context.Context) queries.FindSessionRow {
	return ctx.Value(sessionKey{}).(queries.FindSessionRow)
}

func (a *Auth) requireSession(next http.HandlerFunc) http.Handler {
	return noStore(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token, ok := a.cookies.get(r, sessionCookie)
		if !ok {
			refuseSession(w)
			return
		}
		session, err := a.queries.FindSession(r.Context(), queries.FindSessionParams{
			TokenHash:         hashToken(token),
			RenewBelowSeconds: renewBelow.Seconds(),
		})
		if errors.Is(err, pgx.ErrNoRows) {
			refuseSession(w)
			return
		}
		if err != nil {
			a.fail(w, r, err)
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), sessionKey{}, session)))
	}))
}

// useSession is requireSession for the routes where asking counts as using the app, which renews the session.
func (a *Auth) useSession(next http.HandlerFunc) http.Handler {
	return a.requireSession(func(w http.ResponseWriter, r *http.Request) {
		a.renewSession(w, r)
		next(w, r)
	})
}

// renewSession never fails the request: the session is still alive, and the next use tries again.
func (a *Auth) renewSession(w http.ResponseWriter, r *http.Request) {
	session := current(r.Context())
	if !session.RenewalDue {
		return
	}
	renewed, err := a.queries.RenewSession(r.Context(), queries.RenewSessionParams{
		ID:                session.SessionID,
		LifetimeSeconds:   sessionLifetime.Seconds(),
		RenewBelowSeconds: renewBelow.Seconds(),
	})
	if err != nil {
		a.log.ErrorContext(r.Context(), "a sessão não foi renovada", "erro", err.Error())
		return
	}
	// Zero rows: another request renewed it first, or it has just ended.
	if renewed == 1 {
		token, _ := a.cookies.get(r, sessionCookie)
		a.cookies.set(w, sessionCookie, token, sessionLifetime)
	}
}

// Protect guards a route of another package: it needs a live session and refuses changes from other websites.
func (a *Auth) Protect(next func(w http.ResponseWriter, r *http.Request, accountID string)) http.Handler {
	return a.sameSite(a.useSession(func(w http.ResponseWriter, r *http.Request) {
		next(w, r, current(r.Context()).AccountID)
	}))
}

func refuseSession(w http.ResponseWriter) {
	problem.Write(w, http.StatusUnauthorized, problem.NoSession, "Entre para continuar.")
}

func (a *Auth) fail(w http.ResponseWriter, r *http.Request, err error) {
	a.log.ErrorContext(r.Context(), "o pedido falhou", "erro", err.Error())
	problem.Write(w, http.StatusInternalServerError, problem.Internal, "Algo deu errado. Tente de novo em instantes.")
}

// openSession saves the Discord profile and logs the person in.
func (a *Auth) openSession(ctx context.Context, person discord.Person, userAgent, previousToken string) (string, error) {
	var token string
	err := pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		accountID, err := q.SaveAccount(ctx, queries.SaveAccountParams{
			DiscordID:   &person.ID,
			Username:    &person.Username,
			DisplayName: &person.DisplayName,
			Avatar:      person.Avatar,
		})
		if err != nil {
			return err
		}
		token, err = startSession(ctx, q, accountID, userAgent, previousToken)
		return err
	})
	if err != nil {
		return "", err
	}
	return token, nil
}

// startSession also ends the session this browser already had, which nobody could reach anymore.
func startSession(ctx context.Context, q *queries.Queries, accountID, userAgent, previousToken string) (string, error) {
	if err := q.DeleteExpiredSessions(ctx, accountID); err != nil {
		return "", err
	}
	if previousToken != "" {
		if err := q.DeleteSessionByToken(ctx, hashToken(previousToken)); err != nil {
			return "", err
		}
	}
	token := newToken()
	err := q.CreateSession(ctx, queries.CreateSessionParams{
		AccountID:       accountID,
		TokenHash:       hashToken(token),
		UserAgent:       cleanUserAgent(userAgent),
		LifetimeSeconds: sessionLifetime.Seconds(),
	})
	return token, err
}

func newToken() string {
	var raw [32]byte
	_, _ = rand.Read(raw[:]) // never fails: the program stops if the system has no randomness
	return base64.RawURLEncoding.EncodeToString(raw[:])
}

func hashToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// PostgreSQL refuses text that is not valid UTF-8, and browsers may send any byte here.
func cleanUserAgent(userAgent string) string {
	if len(userAgent) > maxUserAgent {
		userAgent = userAgent[:maxUserAgent]
	}
	return strings.ToValidUTF8(userAgent, "")
}

type accountResponse struct {
	ID        string    `json:"id"`
	Username  string    `json:"usuario"`
	Name      string    `json:"nome"`
	AvatarURL *string   `json:"foto_url"`
	CreatedAt time.Time `json:"criada_em"`
	// Email is null for the account that only has Discord.
	Email *string `json:"email"`
	Owner bool    `json:"dono"`
}

// emailAccount is an account made from an invite: it has no Discord profile, so the email stands in for both names.
func emailAccount(id, email string, owner bool, createdAt time.Time) accountResponse {
	return accountResponse{ID: id, Username: email, Name: email, CreatedAt: createdAt.UTC(), Email: &email, Owner: owner}
}

func (a *Auth) account(w http.ResponseWriter, r *http.Request) {
	session := current(r.Context())
	var avatar *string
	if session.DiscordID != nil {
		avatar = discord.AvatarURL(*session.DiscordID, session.Avatar)
	}
	writeJSON(w, accountResponse{
		ID:        session.AccountID,
		Username:  session.Username,
		Name:      session.DisplayName,
		AvatarURL: avatar,
		CreatedAt: session.CreatedAt.UTC(),
		Email:     session.Email,
		Owner:     session.Owner,
	})
}

func writeJSON(w http.ResponseWriter, body any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(body)
}
