package auth

import (
	"context"
	"net/http"
	"net/mail"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

const inviteLifetime = 24 * time.Hour

var errHasAccount = request.Refusal{
	Status: http.StatusConflict,
	Code:   problem.Conflict,
	Detail: "Este e-mail já tem conta. Nenhum convite foi gerado.",
}

type personResponse struct {
	ID        string    `json:"id"`
	Email     string    `json:"email"`
	Owner     bool      `json:"dono"`
	CreatedAt time.Time `json:"criada_em"`
}

// inviteResponse is a pending invite. It never carries the link, which only the creation gives.
type inviteResponse struct {
	ID        string    `json:"id"`
	Email     string    `json:"email"`
	CreatedAt time.Time `json:"criado_em"`
	ExpiresAt time.Time `json:"expira_em"`
}

type createdInviteResponse struct {
	inviteResponse
	Link string `json:"link"`
}

type guestsResponse struct {
	People  []personResponse `json:"pessoas"`
	Invites []inviteResponse `json:"convites"`
}

// ownerOnly guards what only the owner of the app may do. It refuses before anything of the request is read.
func (a *Auth) ownerOnly(next http.HandlerFunc) http.Handler {
	return a.sameSite(a.useSession(func(w http.ResponseWriter, r *http.Request) {
		if !current(r.Context()).Owner {
			problem.Write(w, http.StatusForbidden, problem.OwnerOnly, "Só o dono do app pode fazer isso.")
			return
		}
		next(w, r)
	}))
}

func (a *Auth) listGuests(w http.ResponseWriter, r *http.Request) {
	people, err := a.queries.ListPeople(r.Context())
	if err != nil {
		a.fail(w, r, err)
		return
	}
	invites, err := a.queries.ListLiveInvites(r.Context())
	if err != nil {
		a.fail(w, r, err)
		return
	}
	list := guestsResponse{
		People:  make([]personResponse, 0, len(people)),
		Invites: make([]inviteResponse, 0, len(invites)),
	}
	for _, person := range people {
		list.People = append(list.People, personResponse{
			ID: person.ID, Email: person.Email, Owner: person.Owner, CreatedAt: person.CreatedAt.UTC(),
		})
	}
	for _, invite := range invites {
		list.Invites = append(list.Invites, inviteResponse{
			ID: invite.ID, Email: invite.Email, CreatedAt: invite.CreatedAt.UTC(), ExpiresAt: invite.ExpiresAt.UTC(),
		})
	}
	writeJSON(w, list)
}

// inviteEmail answers the normalized email of the request, or what is wrong with it.
func inviteEmail(body request.Fields) (email, wrong string) {
	email, _ = request.Read[string](body, emailField)
	email = normalizeEmail(email)
	if email == "" {
		return "", "Escreva o e-mail da pessoa."
	}
	// Only the address itself, the same rule as the owner's: no name, no list, no angle brackets.
	if parsed, err := mail.ParseAddress(email); err != nil || parsed.Address != email || len(email) > maxEmailBytes {
		return "", "Este e-mail não é válido."
	}
	return email, ""
}

// createInvite also replaces: a new invite for the same email ends the one before.
func (a *Auth) createInvite(w http.ResponseWriter, r *http.Request) {
	body, ok := request.Body(w, r)
	if !ok {
		return
	}
	email, wrong := inviteEmail(body)
	if wrong != "" {
		request.RefuseFields(w, []problem.Field{{Name: emailField, Message: wrong}})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), saveTimeout)
	defer cancel()
	token := newToken()
	saved, err := a.saveInvite(ctx, email, token)
	if err != nil {
		request.Fail(w, r, a.log, err)
		return
	}
	// The code goes after "#", which the browser never sends to a server.
	request.WriteJSON(w, http.StatusCreated, createdInviteResponse{
		inviteResponse: inviteResponse{
			ID: saved.ID, Email: email, CreatedAt: saved.CreatedAt.UTC(), ExpiresAt: saved.ExpiresAt.UTC(),
		},
		Link: a.portal.Scheme + "://" + a.portal.Host + "/#convite/" + token,
	})
}

// saveInvite keeps only the hash of the token, and nothing at all when the email already has an account.
func (a *Auth) saveInvite(ctx context.Context, email, token string) (queries.SaveInviteRow, error) {
	var saved queries.SaveInviteRow
	// Outside the transaction, so that the email of whoever never accepted goes even when this request is refused.
	if err := a.queries.DeleteExpiredInvites(ctx); err != nil {
		return saved, err
	}
	err := pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		// Save first and look for the account after, in two commands: never the other way round, nor in one.
		// Someone accepting the old invite right now makes the save wait for them, and only then does the look
		// see their account. Otherwise a live invite stays for a person who already has one.
		var err error
		saved, err = q.SaveInvite(ctx, queries.SaveInviteParams{
			Email: email, TokenHash: hashToken(token), LifetimeSeconds: inviteLifetime.Seconds(),
		})
		if err != nil {
			return err
		}
		taken, err := q.HasAccount(ctx, email)
		if err != nil {
			return err
		}
		if taken {
			return errHasAccount
		}
		return nil
	})
	return saved, err
}

// cancelInvite gives one answer for every id that is not a pending invite.
func (a *Auth) cancelInvite(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var cancelled int64
	if uuidPattern.MatchString(id) {
		var err error
		cancelled, err = a.queries.DeleteInvite(r.Context(), id)
		if err != nil {
			a.fail(w, r, err)
			return
		}
	}
	if cancelled == 0 {
		problem.Write(w, http.StatusNotFound, problem.NotFound, "Este convite não está mais pendente.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
