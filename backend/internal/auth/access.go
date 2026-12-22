package auth

import (
	"net/http"
	"net/url"
	"regexp"
	"time"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
)

var uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$`)

type sessionResponse struct {
	ID        string    `json:"id"`
	UserAgent string    `json:"navegador"`
	CreatedAt time.Time `json:"criada_em"`
	ExpiresAt time.Time `json:"expira_em"`
	Current   bool      `json:"atual"`
}

func (a *Auth) logout(w http.ResponseWriter, r *http.Request) {
	session := current(r.Context())
	if _, err := a.queries.DeleteSession(r.Context(), queries.DeleteSessionParams{ID: session.SessionID, AccountID: session.AccountID}); err != nil {
		a.fail(w, r, err)
		return
	}
	a.cookies.clear(w, sessionCookie)
	w.WriteHeader(http.StatusNoContent)
}

func (a *Auth) listSessions(w http.ResponseWriter, r *http.Request) {
	asking := current(r.Context())
	sessions, err := a.queries.ListSessions(r.Context(), asking.AccountID)
	if err != nil {
		a.fail(w, r, err)
		return
	}
	list := make([]sessionResponse, 0, len(sessions))
	for _, session := range sessions {
		list = append(list, sessionResponse{
			ID:        session.ID,
			UserAgent: session.UserAgent,
			CreatedAt: session.CreatedAt.UTC(),
			ExpiresAt: session.ExpiresAt.UTC(),
			Current:   session.ID == asking.SessionID,
		})
	}
	writeJSON(w, list)
}

// endSession gives the same answer for an unknown, malformed or someone else's id.
func (a *Auth) endSession(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var ended int64
	if uuidPattern.MatchString(id) {
		var err error
		ended, err = a.queries.DeleteSession(r.Context(), queries.DeleteSessionParams{ID: id, AccountID: current(r.Context()).AccountID})
		if err != nil {
			a.fail(w, r, err)
			return
		}
	}
	if ended == 0 {
		problem.Write(w, http.StatusNotFound, problem.NotFound, "Esta sessão não existe.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// trustedOrigins stops other websites from acting with the person's cookie.
func trustedOrigins(addresses ...*url.URL) func(http.Handler) http.Handler {
	protection := http.NewCrossOriginProtection()
	for _, address := range addresses {
		if err := protection.AddTrustedOrigin(address.Scheme + "://" + address.Host); err != nil {
			panic(err) // the configuration only lets valid origins through
		}
	}
	protection.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		problem.Write(w, http.StatusForbidden, problem.OriginRefused, "Este pedido veio de um site que não é o FastApply.")
	}))
	return protection.Handler
}
