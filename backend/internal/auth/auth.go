// Package auth creates accounts, logs people in and keeps their sessions.
package auth

import (
	"log/slog"
	"net/http"
	"net/url"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const blockedInvite = "Muitas tentativas. Espere alguns minutos e tente de novo."

type Config struct {
	// PublicURL is the API address as the browser sees it.
	PublicURL *url.URL
	// PortalURL is the portal address, where the invite and new password links point.
	PortalURL *url.URL
	// Proxies is how many proxies of ours add themselves to X-Forwarded-For.
	Proxies int
	// OwnerEmail and OwnerCode open the first access, while there is no owner. Both empty turn it off.
	OwnerEmail string
	OwnerCode  string
	// OwnerPasswordCode lets the owner who forgot the password set a new one, once. Empty turns it off.
	OwnerPasswordCode string
}

type Auth struct {
	pool    *pgxpool.Pool
	queries *queries.Queries
	portal  *url.URL
	proxies int
	cookies cookieJar
	// inviteAttempts counts dead invite links per address. The login counts per email, in the database.
	inviteAttempts *attempts
	// resetAttempts counts dead new password links per address, apart from the invite ones.
	resetAttempts *attempts
	sameSite      func(http.Handler) http.Handler
	log           *slog.Logger
	ownerEmail    string
	// ownerCodeHash stays nil without a configured code, so that no value matches it.
	ownerCodeHash []byte
	// passwordCodeHash is the emergency code, nil when it is not configured.
	passwordCodeHash []byte
	hash             func(password string) string
	verify           func(stored, password string) (bool, error)
	hashing          slots
}

func New(cfg Config, pool *pgxpool.Pool, log *slog.Logger) *Auth {
	a := &Auth{
		pool:           pool,
		queries:        queries.New(pool),
		portal:         cfg.PortalURL,
		proxies:        cfg.Proxies,
		cookies:        cookieJar{secure: cfg.PublicURL.Scheme == "https"},
		inviteAttempts: newAttempts(time.Now),
		resetAttempts:  newAttempts(time.Now),
		sameSite:       trustedOrigins(cfg.PublicURL, cfg.PortalURL),
		log:            log,
		hash:           hashPassword,
		verify:         passwordMatches,
		hashing:        make(slots, maxHashing),
	}
	if cfg.OwnerCode != "" {
		a.ownerEmail, a.ownerCodeHash = normalizeEmail(cfg.OwnerEmail), hashToken(cfg.OwnerCode)
	}
	if cfg.OwnerPasswordCode != "" {
		a.passwordCodeHash = hashToken(cfg.OwnerPasswordCode)
		log.Warn("o código de emergência do dono está ligado: apague a variável depois de usar")
	}
	return a
}

func (a *Auth) Routes() []servidor.Route {
	return []servidor.Route{
		{Pattern: "POST /v1/invites/check", Handler: a.inviteRoute(a.checkInvite)},
		{Pattern: "POST /v1/accounts", Handler: a.inviteRoute(a.createAccount)},
		{Pattern: "POST /v1/auth/login", Handler: noStore(a.sameSite(http.HandlerFunc(a.passwordLogin)))},
		{Pattern: "POST /v1/auth/password", Handler: noStore(a.sameSite(a.limitAttempts(a.resetAttempts, blockedInvite, a.changePassword)))},
		// Not useSession: a renewed cookie in the same answer could give back the one that leaving erases.
		{Pattern: "POST /v1/auth/logout", Handler: a.sameSite(a.requireSession(a.logout))},
		{Pattern: "GET /v1/account", Handler: a.useSession(a.account)},
		// POST, because a proxy may drop the body of a DELETE. Not useSession, for the same reason as leaving.
		{Pattern: "POST /v1/account/delete", Handler: noStore(a.sameSite(a.requireSession(a.deleteAccount)))},
		{Pattern: "GET /v1/sessions", Handler: a.useSession(a.listSessions)},
		{Pattern: "DELETE /v1/sessions/{id}", Handler: a.sameSite(a.useSession(a.endSession))},
		{Pattern: "GET /v1/guests", Handler: a.ownerOnly(a.listGuests)},
		{Pattern: "PUT /v1/guests/{id}/block", Handler: a.ownerOnly(a.blockGuest)},
		{Pattern: "DELETE /v1/guests/{id}/block", Handler: a.ownerOnly(a.unblockGuest)},
		{Pattern: "POST /v1/guests/{id}/password-reset", Handler: a.ownerOnly(a.createPasswordReset)},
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
