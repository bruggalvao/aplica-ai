package auth_test

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/lucasmarujo/FastApply/backend/internal/discord"
)

func (b *browser) wantRefusal(response *http.Response, reason string) {
	b.t.Helper()
	want := portal + "?erro_login=" + reason
	if response.StatusCode != http.StatusFound || response.Header.Get("Location") != want {
		b.t.Errorf("got %d to %q, want %q", response.StatusCode, response.Header.Get("Location"), want)
	}
	if b.cookie("fa_sessao") != "" {
		b.t.Error("a refused login left a session cookie")
	}
}

func TestRefusedLoginsCreateNothing(t *testing.T) {
	for name, test := range map[string]struct {
		err    error
		reason string
	}{
		"code refused":  {discord.ErrCodeRefused, "codigo_recusado"},
		"not a member":  {discord.ErrNotMember, "fora_da_comunidade"},
		"rules pending": {discord.ErrRulesPending, "regras_pendentes"},
		"unavailable":   {fmt.Errorf("%w: status 503", discord.ErrUnavailable), "discord_indisponivel"},
		"anything else": {errors.New("unexpected"), "discord_indisponivel"},
	} {
		t.Run(name, func(t *testing.T) {
			api := newAPI(t)
			b := api.browser(t)
			api.provider.prepare("bad", discord.Person{}, test.err)
			b.wantRefusal(b.finish(b.start(), "bad"), test.reason)
			if accounts, sessions := api.count(t, "account"), api.count(t, "session"); accounts+sessions != 0 {
				t.Errorf("%d accounts and %d sessions were created", accounts, sessions)
			}
		})
	}
}

func TestLeavingTheCommunityGetsTheSameAnswerAsNeverJoining(t *testing.T) {
	api := newAPI(t)
	api.browser(t).login(maria)
	api.provider.prepare("left", discord.Person{}, discord.ErrNotMember)
	api.provider.prepare("never", discord.Person{}, discord.ErrNotMember)

	former, stranger := api.browser(t), api.browser(t)
	former.wantRefusal(former.finish(former.start(), "left"), "fora_da_comunidade")
	stranger.wantRefusal(stranger.finish(stranger.start(), "never"), "fora_da_comunidade")
}

func TestLoginMustStartInTheSameBrowser(t *testing.T) {
	api := newAPI(t)
	api.provider.prepare("good", maria, nil)

	victim := api.browser(t)
	attackerState := api.browser(t).start()
	victim.wantRefusal(victim.finish(attackerState, "good"), "pedido_invalido")
	victim.start()
	victim.wantRefusal(victim.finish(attackerState, "good"), "pedido_invalido")
	victim.wantRefusal(victim.do(http.MethodGet, callbackPath+"?code=good"), "pedido_invalido")
	victim.wantRefusal(victim.finish(strings.Repeat("a", 5000), "good"), "pedido_invalido")
	victim.wantRefusal(victim.do(http.MethodGet, callbackPath+"?state="+victim.start()), "pedido_invalido")

	if api.provider.calls != 0 {
		t.Errorf("Discord was called %d times", api.provider.calls)
	}
}

func TestCallbackAddressCannotBeReplayedInTheSameBrowser(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	api.provider.prepare("bad", discord.Person{}, discord.ErrNotMember)
	state := b.start()
	b.wantRefusal(b.finish(state, "bad"), "fora_da_comunidade")
	b.wantRefusal(b.finish(state, "bad"), "pedido_invalido")
}

func TestTwoTabsCanBothFinishTheLogin(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	api.provider.prepare("good", maria, nil)
	first, second := b.start(), b.start()
	if first == second {
		t.Fatal("two attempts share the same state")
	}
	for _, state := range []string{first, second} {
		if location := b.finish(state, "good").Header.Get("Location"); location != portal {
			t.Errorf("login ended at %q", location)
		}
	}
}

func TestCancellingOrADiscordErrorReturnsToThePortal(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	for discordError, reason := range map[string]string{"access_denied": "cancelado", "server_error": "discord_indisponivel"} {
		query := url.Values{"state": {b.start()}, "error": {discordError}}
		b.wantRefusal(b.do(http.MethodGet, callbackPath+"?"+query.Encode()), reason)
	}
}

func TestTheRequestCannotChooseWhereTheLoginEnds(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	api.provider.prepare("good", maria, nil)
	evil := url.QueryEscape("https://evil.test")
	start := b.do(http.MethodGet, loginPath+"?redirect="+evil+"&voltar="+evil, "Host", "evil.test", "X-Forwarded-Host", "evil.test")
	state := parse(t, start.Header.Get("Location")).Query().Get("state")
	end := b.do(http.MethodGet, callbackPath+"?code=good&state="+state+"&redirect="+evil+"&redirect_uri="+evil, "X-Forwarded-Host", "evil.test")
	if location := end.Header.Get("Location"); location != portal {
		t.Errorf("login ended at %q", location)
	}
}

func TestLogsNeverHoldSecrets(t *testing.T) {
	api := newAPI(t)
	b := api.browser(t)
	api.provider.prepare("secret-good", maria, nil)
	api.provider.prepare("secret-bad", discord.Person{}, discord.ErrNotMember)
	api.provider.prepare("secret-down", discord.Person{}, discord.ErrUnavailable)

	var secrets []string
	for _, code := range []string{"secret-bad", "secret-down", "secret-unknown", "secret-good"} {
		state := b.start()
		secrets = append(secrets, code, state)
		b.finish(state, code)
	}
	secrets = append(secrets, b.cookie("fa_sessao"))

	state := b.start()
	secrets = append(secrets, state)
	api.pool.Close()
	b.finish(state, "secret-good")
	wantProblem(t, b.do(http.MethodGet, accountPath), http.StatusInternalServerError, "erro_interno")

	logs := api.logs.String()
	for _, secret := range secrets {
		if secret == "" || strings.Contains(logs, secret) {
			t.Errorf("the logs hold %q", secret)
		}
	}
	for _, reason := range []string{"fora_da_comunidade", "discord_indisponivel", "codigo_recusado", "erro_interno"} {
		if !strings.Contains(logs, reason) {
			t.Errorf("the logs do not tell why a login failed: %s", reason)
		}
	}
}
