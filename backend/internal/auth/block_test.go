package auth_test

import (
	"net/http"
	"net/url"
	"strconv"
	"testing"

	"github.com/lucasmarujo/FastApply/backend/internal/discord"
)

const attackerIP, otherIP = "203.0.113.1", "203.0.113.2"

// attempt runs a whole login from an address and returns the status of the first answer that is not a redirect.
func (b *browser) attempt(ip, code string) *http.Response {
	b.t.Helper()
	start := b.do(http.MethodGet, loginPath, "X-Forwarded-For", ip)
	if start.StatusCode != http.StatusFound {
		return start
	}
	state := parse(b.t, start.Header.Get("Location")).Query().Get("state")
	return b.do(http.MethodGet, callbackPath+"?"+url.Values{"state": {state}, "code": {code}}.Encode(), "X-Forwarded-For", ip)
}

func TestTenRefusedLoginsBlockTheAddress(t *testing.T) {
	for _, reason := range []error{discord.ErrNotMember, discord.ErrCodeRefused} {
		t.Run(reason.Error(), func(t *testing.T) {
			api := newAPI(t)
			member := api.browser(t)
			member.login(maria)
			b := api.browser(t)
			api.provider.prepare("bad", discord.Person{}, reason)
			pending := b.start()

			for i := range 10 {
				if got := b.attempt(attackerIP, "bad").StatusCode; got != http.StatusFound {
					t.Fatalf("attempt %d answered %d", i+1, got)
				}
			}
			calls := api.provider.calls
			blocked := b.attempt(attackerIP, "code-101")
			wait, _ := strconv.Atoi(blocked.Header.Get("Retry-After"))
			if wait < 890 || wait > 900 {
				t.Errorf("Retry-After = %q", blocked.Header.Get("Retry-After"))
			}
			wantProblem(t, blocked, http.StatusTooManyRequests, "muitas_tentativas")
			callback := b.do(http.MethodGet, callbackPath+"?code=code-101&state="+pending, "X-Forwarded-For", attackerIP)
			wantProblem(t, callback, http.StatusTooManyRequests, "muitas_tentativas")
			if api.provider.calls != calls {
				t.Error("a blocked address still reaches Discord")
			}

			member.wantStatus(http.StatusOK, http.MethodGet, accountPath, "X-Forwarded-For", attackerIP)
			member.wantStatus(http.StatusNoContent, http.MethodPost, logoutPath, "X-Forwarded-For", attackerIP)
			if location := b.attempt(otherIP, "code-101").Header.Get("Location"); location != portal {
				t.Errorf("another address ended at %q", location)
			}
		})
	}
}

func TestWhatIsNotThePersonsFaultDoesNotBlock(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	api.provider.prepare("rules", discord.Person{}, discord.ErrRulesPending)
	api.provider.prepare("down", discord.Person{}, discord.ErrUnavailable)
	api.provider.prepare("good", maria, nil)

	for range 12 {
		b.attempt(attackerIP, "rules")
		b.attempt(attackerIP, "down")
		b.do(http.MethodGet, callbackPath+"?state=forged&code=x", "X-Forwarded-For", attackerIP)
		b.do(http.MethodGet, callbackPath+"?error=access_denied&state="+b.start(), "X-Forwarded-For", attackerIP)
	}
	if location := b.attempt(attackerIP, "good").Header.Get("Location"); location != portal {
		t.Errorf("login ended at %q", location)
	}
}

func TestSuccessfulLoginStartsTheCountAgain(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	api.provider.prepare("bad", discord.Person{}, discord.ErrNotMember)
	api.provider.prepare("good", maria, nil)
	for _, code := range []string{"bad", "good", "bad", "good"} {
		for range 9 {
			if got := b.attempt(attackerIP, code).StatusCode; got != http.StatusFound {
				t.Fatalf("%s answered %d", code, got)
			}
		}
	}
}
