package auth

import (
	"net/http"
	"time"
)

const (
	sessionCookie = "fa_sessao"
	// A session ends this long after it was last used.
	sessionLifetime = 30 * 24 * time.Hour
	// The lifetime starts again at most this often, so that not every request writes to the database.
	sessionRenewInterval = time.Hour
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
