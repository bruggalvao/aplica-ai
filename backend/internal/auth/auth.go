// Package auth creates accounts, logs people in and keeps their sessions.
package auth

import (
	"context"
	"log/slog"
	"net/http"
	"net/url"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/discord"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const CallbackPath = "/v1/auth/discord/callback"

const (
	blockedLogin  = "Muitas tentativas de login. Espere alguns minutos e tente de novo."
	blockedInvite = "Muitas tentativas. Espere alguns minutos e tente de novo."
)

// Provider confirms who a person is. Identify only returns a Person for members of the community.
type Provider interface {
	AuthorizeURL(state string) string
	Identify(ctx context.Context, code string) (discord.Person, error)
}

type Config struct {
	// PublicURL is the API address as the browser sees it.
	PublicURL *url.URL
	// PortalURL is where people land after the login.
	PortalURL *url.URL
	// Proxies is how many proxies of ours add themselves to X-Forwarded-For.
	Proxies int
	// OwnerEmail and OwnerCode open the first access, while there is no owner. Both empty turn it off.
	OwnerEmail string
	OwnerCode  string
}

type Auth struct {
	provider Provider
	pool     *pgxpool.Pool
	queries  *queries.Queries
	portal   *url.URL
	proxies  int
	cookies  cookieJar
	attempts *attempts
	// inviteAttempts is apart from the login's, so that blocking one never blocks the other.
	inviteAttempts *attempts
	sameSite       func(http.Handler) http.Handler
	log            *slog.Logger
	ownerEmail     string
	// ownerCodeHash stays nil without a configured code, so that no value matches it.
	ownerCodeHash []byte
	hash          func(password string) string
	verify        func(stored, password string) (bool, error)
	hashing       slots
}

func New(cfg Config, provider Provider, pool *pgxpool.Pool, log *slog.Logger) *Auth {
	a := &Auth{
		provider:       provider,
		pool:           pool,
		queries:        queries.New(pool),
		portal:         cfg.PortalURL,
		proxies:        cfg.Proxies,
		cookies:        cookieJar{secure: cfg.PublicURL.Scheme == "https"},
		attempts:       newAttempts(time.Now),
		inviteAttempts: newAttempts(time.Now),
		sameSite:       trustedOrigins(cfg.PublicURL, cfg.PortalURL),
		log:            log,
		hash:           hashPassword,
		verify:         passwordMatches,
		hashing:        make(slots, maxHashing),
	}
	if cfg.OwnerCode != "" {
		a.ownerEmail, a.ownerCodeHash = normalizeEmail(cfg.OwnerEmail), hashToken(cfg.OwnerCode)
	}
	return a
}

func (a *Auth) Routes() []servidor.Route {
	return []servidor.Route{
		{Pattern: "POST /v1/invites/check", Handler: a.inviteRoute(a.checkInvite)},
		{Pattern: "POST /v1/accounts", Handler: a.inviteRoute(a.createAccount)},
		{Pattern: "POST /v1/auth/login", Handler: noStore(a.sameSite(http.HandlerFunc(a.passwordLogin)))},
		{Pattern: "GET /v1/auth/discord", Handler: a.limitAttempts(a.attempts, blockedLogin, a.start)},
		{Pattern: "GET " + CallbackPath, Handler: a.limitAttempts(a.attempts, blockedLogin, a.callback)},
		// Not useSession: a renewed cookie in the same answer could give back the one that leaving erases.
		{Pattern: "POST /v1/auth/logout", Handler: a.sameSite(a.requireSession(a.logout))},
		{Pattern: "GET /v1/account", Handler: a.useSession(a.account)},
		{Pattern: "GET /v1/sessions", Handler: a.useSession(a.listSessions)},
		{Pattern: "DELETE /v1/sessions/{id}", Handler: a.sameSite(a.useSession(a.endSession))},
		{Pattern: "GET /v1/guests", Handler: a.ownerOnly(a.listGuests)},
		{Pattern: "POST /v1/invites", Handler: a.ownerOnly(a.createInvite)},
		{Pattern: "DELETE /v1/invites/{id}", Handler: a.ownerOnly(a.cancelInvite)},
	}
}

// inviteRoute refuses other websites before counting, so that they cannot get a person's address blocked.
func (a *Auth) inviteRoute(next http.HandlerFunc) http.Handler {
	return noStore(a.sameSite(a.limitAttempts(a.inviteAttempts, blockedInvite, next)))
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}
