package auth

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"net/http"
	"time"
)

const (
	sessionCookie = "fa_sessao"
	stateCookie   = "fa_login_"
	// A session ends this long after it was last used.
	sessionLifetime = 30 * 24 * time.Hour
	// The lifetime starts again at most this often, so that not every request writes to the database.
	sessionRenewInterval = time.Hour
	stateLifetime        = 10 * time.Minute
	maxStateLength       = 100
)

type cookieJar struct{ secure bool }

// name adds the prefix that stops a sibling subdomain from planting the cookie. Browsers only accept it over HTTPS.
func (c cookieJar) name(base string) string {
	if c.secure {
		return "__Host-" + base
	}
	return base
}

func (c cookieJar) set(w http.ResponseWriter, base, value string, lifetime time.Duration) {
	c.write(w, base, value, int(lifetime.Seconds()))
}

func (c cookieJar) clear(w http.ResponseWriter, base string) {
	c.write(w, base, "", -1)
}

func (c cookieJar) write(w http.ResponseWriter, base, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name:     c.name(base),
		Value:    value,
		Path:     "/",
		MaxAge:   maxAge,
		Secure:   c.secure,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})
}

func (c cookieJar) get(r *http.Request, base string) (string, bool) {
	cookie, err := r.Cookie(c.name(base))
	if err != nil || cookie.Value == "" {
		return "", false
	}
	return cookie.Value, true
}

func (c cookieJar) setState(w http.ResponseWriter, state string) {
	c.set(w, stateCookieFor(state), state, stateLifetime)
}

// takeState reports whether this browser started the login attempt, and consumes the attempt.
func (c cookieJar) takeState(w http.ResponseWriter, r *http.Request, state string) bool {
	if state == "" || len(state) > maxStateLength {
		return false
	}
	value, ok := c.get(r, stateCookieFor(state))
	if !ok {
		return false
	}
	c.clear(w, stateCookieFor(state))
	return subtle.ConstantTimeCompare([]byte(value), []byte(state)) == 1
}

// Each attempt has its own cookie, so two open tabs do not invalidate each other.
func stateCookieFor(state string) string {
	sum := sha256.Sum256([]byte(state))
	return stateCookie + hex.EncodeToString(sum[:8])
}
