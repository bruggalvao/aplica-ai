package auth

import (
	"context"
	"crypto/rand"
	"errors"
	"net/http"
	"net/url"
	"time"

	"github.com/lucasmarujo/FastApply/backend/internal/discord"
)

// Together they stay under the server's write timeout, so the person always gets an answer.
const (
	identifyTimeout = 8 * time.Second
	saveTimeout     = 4 * time.Second
)

// reason is the code the portal receives in erro_login.
type reason string

const (
	reasonInvalidRequest     reason = "pedido_invalido"
	reasonCancelled          reason = "cancelado"
	reasonCodeRefused        reason = "codigo_recusado"
	reasonNotMember          reason = "fora_da_comunidade"
	reasonRulesPending       reason = "regras_pendentes"
	reasonDiscordUnavailable reason = "discord_indisponivel"
	reasonInternal           reason = "erro_interno"
)

// counts leaves forged requests out: any website can fire them from the person's browser, to get them blocked.
func (r reason) counts() bool {
	return r == reasonCodeRefused || r == reasonNotMember
}

func (a *Auth) start(w http.ResponseWriter, r *http.Request) {
	state := rand.Text()
	a.cookies.setState(w, state)
	http.Redirect(w, r, a.provider.AuthorizeURL(state), http.StatusFound)
}

func (a *Auth) callback(w http.ResponseWriter, r *http.Request) {
	token, failure := a.login(w, r)
	if failure != "" {
		a.log.InfoContext(r.Context(), "login recusado", "motivo", failure)
		if failure.counts() {
			a.attempts.fail(a.origin(r))
		}
		http.Redirect(w, r, a.portalURL(failure), http.StatusFound)
		return
	}
	a.attempts.succeed(a.origin(r))
	a.cookies.set(w, sessionCookie, token, sessionLifetime)
	http.Redirect(w, r, a.portalURL(""), http.StatusFound)
}

func (a *Auth) login(w http.ResponseWriter, r *http.Request) (token string, failure reason) {
	query := r.URL.Query()
	if !a.cookies.takeState(w, r, query.Get("state")) {
		return "", reasonInvalidRequest
	}
	if refusal := query.Get("error"); refusal != "" {
		if refusal == "access_denied" {
			return "", reasonCancelled
		}
		return "", reasonDiscordUnavailable
	}
	code := query.Get("code")
	if code == "" {
		return "", reasonInvalidRequest
	}

	person, err := a.identify(r.Context(), code)
	if err != nil {
		return "", a.reasonFor(r.Context(), err)
	}

	ctx, cancel := context.WithTimeout(r.Context(), saveTimeout)
	defer cancel()
	previous, _ := a.cookies.get(r, sessionCookie)
	token, err = a.openSession(ctx, person, r.UserAgent(), previous)
	if err != nil {
		a.log.ErrorContext(r.Context(), "a sessão não foi criada", "erro", err.Error())
		return "", reasonInternal
	}
	return token, ""
}

func (a *Auth) identify(ctx context.Context, code string) (discord.Person, error) {
	ctx, cancel := context.WithTimeout(ctx, identifyTimeout)
	defer cancel()
	return a.provider.Identify(ctx, code)
}

func (a *Auth) reasonFor(ctx context.Context, err error) reason {
	switch {
	case errors.Is(err, discord.ErrCodeRefused):
		return reasonCodeRefused
	case errors.Is(err, discord.ErrNotMember):
		return reasonNotMember
	case errors.Is(err, discord.ErrRulesPending):
		return reasonRulesPending
	default:
		a.log.WarnContext(ctx, "o Discord não confirmou a pessoa", "erro", err.Error())
		return reasonDiscordUnavailable
	}
}

func (a *Auth) portalURL(failure reason) string {
	target := *a.portal
	if failure != "" {
		target.RawQuery = url.Values{"erro_login": {string(failure)}}.Encode()
	}
	return target.String()
}
