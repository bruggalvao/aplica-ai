package auth_test

import (
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/lucasmarujo/FastApply/backend/internal/discord"
)

const deadToken = "never-generated"

func (b *browser) checkFrom(ip, invite string) *http.Response {
	b.t.Helper()
	return b.send(http.MethodPost, checkPath, object(b.t, map[string]any{"convite": invite}), "X-Forwarded-For", ip)
}

func (b *browser) createFrom(ip, invite, password string) *http.Response {
	b.t.Helper()
	body := object(b.t, map[string]any{"convite": invite, "senha": password})
	return b.send(http.MethodPost, accountsPath, body, "X-Forwarded-For", ip)
}

// refuse sends dead links from an address, taking turns between the two routes.
func (b *browser) refuse(ip string, times int) {
	b.t.Helper()
	for i := range times {
		var response *http.Response
		if i%2 == 0 {
			response = b.checkFrom(ip, deadToken)
		} else {
			response = b.createFrom(ip, deadToken, goodSecret)
		}
		if response.StatusCode != http.StatusGone {
			b.t.Fatalf("refusal %d answered %d", i+1, response.StatusCode)
		}
	}
}

func wantBlocked(t *testing.T, response *http.Response) {
	t.Helper()
	wait, err := strconv.Atoi(response.Header.Get("Retry-After"))
	if err != nil || wait < 890 || wait > 900 {
		t.Errorf("Retry-After = %q", response.Header.Get("Retry-After"))
	}
	if len(response.Cookies()) != 0 {
		t.Error("a blocked request set a cookie")
	}
	wantProblem(t, response, http.StatusTooManyRequests, "muitas_tentativas")
}

// A blocked address gets nothing, not even with a good link: letting it through would tell a guess that worked.
func TestTenDeadLinksBlockBothRoutesAndKeepTheInviteValid(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)
	b.refuse(attackerIP, 10)

	wantBlocked(t, b.checkFrom(attackerIP, inviteToken))
	wantBlocked(t, b.createFrom(attackerIP, inviteToken, goodSecret))
	// The block comes before the body is read.
	wantBlocked(t, b.send(http.MethodPost, accountsPath, "not json", "X-Forwarded-For", attackerIP))
	api.wantCounts(t, 0, 0, 1)

	if response := b.createFrom(otherIP, inviteToken, goodSecret); response.StatusCode != http.StatusCreated {
		t.Errorf("another address answered %d", response.StatusCode)
	}
}

// Otherwise whoever holds one valid link would use it every nine guesses and never be blocked.
func TestUsingAValidLinkDoesNotResetTheCount(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)
	b.refuse(attackerIP, 9)
	if response := b.checkFrom(attackerIP, inviteToken); response.StatusCode != http.StatusOK {
		t.Fatalf("checking a valid link answered %d", response.StatusCode)
	}
	if response := b.createFrom(attackerIP, inviteToken, goodSecret); response.StatusCode != http.StatusCreated {
		t.Fatalf("creating with a valid link answered %d", response.StatusCode)
	}
	b.refuse(attackerIP, 1)

	wantBlocked(t, b.checkFrom(attackerIP, deadToken))
}

// The link can die while the password is hashed. That refusal costs the most, so it counts too.
func TestLinkThatDiesWhileTheAccountIsBeingSavedCounts(t *testing.T) {
	api := newAPI(t)
	api.login.WrapHash(func(hash func(string) string) func(string) string {
		return func(password string) string {
			if _, err := api.pool.Exec(t.Context(), `DELETE FROM invite`); err != nil {
				t.Error(err)
			}
			return hash(password)
		}
	})
	b := api.browser(t)
	for i := range 10 {
		api.invite(t, "ana@x.com", inviteToken, time.Hour)
		if response := b.createFrom(attackerIP, inviteToken, goodSecret); response.StatusCode != http.StatusGone {
			t.Fatalf("refusal %d answered %d", i+1, response.StatusCode)
		}
	}

	wantBlocked(t, b.checkFrom(attackerIP, deadToken))
}

// A person who mistypes must not be locked out of their own invite.
func TestOnlyDeadLinksCount(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)
	for range 10 {
		for want, response := range map[int]*http.Response{
			http.StatusBadRequest:            b.send(http.MethodPost, checkPath, "not json", "X-Forwarded-For", attackerIP),
			http.StatusUnprocessableEntity:   b.createFrom(attackerIP, inviteToken, "curta12"),
			http.StatusRequestEntityTooLarge: b.checkFrom(attackerIP, strings.Repeat("a", 129<<10)),
		} {
			if response.StatusCode != want {
				t.Fatalf("answered %d, want %d", response.StatusCode, want)
			}
		}
	}

	if response := b.checkFrom(attackerIP, inviteToken); response.StatusCode != http.StatusOK {
		t.Errorf("checking answered %d", response.StatusCode)
	}
}

// The busy answer is the API's fault, not the person's.
func TestBusyAnswersDoNotCount(t *testing.T) {
	api := newAPI(t)
	held := holdHashing(t, api)
	answers := make(chan *http.Response, hashingCeiling)
	for i := range hashingCeiling {
		token := "invite-" + strconv.Itoa(i)
		api.invite(t, token+"@x.com", token, time.Hour)
		held.create(t, api, token, answers)
	}
	for range hashingCeiling {
		receive(t, held.started)
	}
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)
	for range 10 {
		wantBusy(t, b.createFrom(attackerIP, inviteToken, goodSecret))
	}

	if response := b.checkFrom(attackerIP, inviteToken); response.StatusCode != http.StatusOK {
		t.Errorf("checking answered %d", response.StatusCode)
	}
	held.release()
	for range hashingCeiling {
		receive(t, answers)
	}
}

func TestInviteBlockAndLoginBlockDoNotTouchEachOther(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	api.provider.prepare("bad", discord.Person{}, discord.ErrCodeRefused)
	b := api.browser(t)

	b.refuse(attackerIP, 10)
	if response := b.do(http.MethodGet, loginPath, "X-Forwarded-For", attackerIP); response.StatusCode != http.StatusFound {
		t.Errorf("the invite block reached the login: %d", response.StatusCode)
	}

	for range 10 {
		b.attempt(otherIP, "bad")
	}
	if response := b.do(http.MethodGet, loginPath, "X-Forwarded-For", otherIP); response.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("the login was not blocked: %d", response.StatusCode)
	}
	if response := b.checkFrom(otherIP, inviteToken); response.StatusCode != http.StatusOK {
		t.Errorf("the login block reached the invite: %d", response.StatusCode)
	}
}

// Another website runs in the person's browser, with their address: counting it would let it lock them out.
func TestAnotherWebsiteCannotBlockAnAddress(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	b := api.browser(t)
	dead := object(t, map[string]any{"convite": deadToken})
	for range 15 {
		wantProblem(t, b.send(http.MethodPost, checkPath, dead, "X-Forwarded-For", attackerIP, "Origin", "https://evil.test"),
			http.StatusForbidden, "origem_recusada")
	}

	if response := b.checkFrom(attackerIP, inviteToken); response.StatusCode != http.StatusOK {
		t.Errorf("checking answered %d", response.StatusCode)
	}
}

// A failure of the API is nobody's guess: counting it would lock people out while it is already broken.
func TestServerFailuresDoNotCount(t *testing.T) {
	api := newAPI(t)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	api.exec(t, `ALTER TABLE session ADD CONSTRAINT broken CHECK (false) NOT VALID`)
	b := api.browser(t)
	for i := range 10 {
		if response := b.createFrom(attackerIP, inviteToken, goodSecret); response.StatusCode != http.StatusInternalServerError {
			t.Fatalf("failure %d answered %d", i+1, response.StatusCode)
		}
	}

	if response := b.checkFrom(attackerIP, inviteToken); response.StatusCode != http.StatusOK {
		t.Errorf("checking answered %d", response.StatusCode)
	}
}
