package discord

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

const (
	goodToken  = `{"access_token":"secret-access","token_type":"Bearer","expires_in":604800,"refresh_token":"secret-refresh"}`
	goodUser   = `{"id":"7","username":"maria","global_name":"Maria Silva","avatar":"abc"}`
	goodMember = `{"user":{"id":"7","username":"maria"},"roles":[],"pending":false}`
)

type reply struct {
	status int
	body   string
}

// discordAnswering imitates Discord over real HTTP and checks what the client sends.
func discordAnswering(t *testing.T, token, user, member reply) *Client {
	t.Helper()
	send := func(w http.ResponseWriter, r reply) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(r.status)
		_, _ = io.WriteString(w, r.body)
	}
	bearer := func(next reply) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Authorization") != "Bearer secret-access" {
				t.Errorf("%s without the access token", r.URL.Path)
			}
			if !strings.HasPrefix(r.UserAgent(), "DiscordBot (") {
				t.Errorf("%s with User-Agent %q", r.URL.Path, r.UserAgent())
			}
			send(w, next)
		}
	}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /oauth2/token", func(w http.ResponseWriter, r *http.Request) {
		id, secret, _ := r.BasicAuth()
		if id != "client" || secret != "secret-client" || r.FormValue("code") != "secret-code" ||
			r.FormValue("grant_type") != "authorization_code" || r.FormValue("redirect_uri") != "http://localhost:8080/back" {
			t.Errorf("unexpected token request: %v", r.Form)
		}
		send(w, token)
	})
	mux.HandleFunc("GET /users/@me", bearer(user))
	mux.HandleFunc("GET /users/@me/guilds/42/member", bearer(member))
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	return clientFor(server.URL)
}

func clientFor(address string) *Client {
	client := NewClient("client", "secret-client", "42", &url.URL{Scheme: "http", Host: "localhost:8080", Path: "/back"})
	client.apiURL = address
	return client
}

func TestAuthorizeURLAsksOnlyForIdentityAndMembership(t *testing.T) {
	address, err := url.Parse(clientFor("").AuthorizeURL("abc"))
	if err != nil {
		t.Fatal(err)
	}
	query := address.Query()
	if address.Host != "discord.com" || query.Get("scope") != "identify guilds.members.read" || query.Get("state") != "abc" ||
		query.Get("response_type") != "code" || query.Get("redirect_uri") != "http://localhost:8080/back" || query.Get("client_id") != "client" {
		t.Errorf("unexpected address: %s", address)
	}
}

func TestIdentifyAcceptsOnlyConfirmedMembers(t *testing.T) {
	ok := func(body string) reply { return reply{http.StatusOK, body} }
	for name, test := range map[string]struct {
		token, user, member reply
		want                error
	}{
		"member":                        {ok(goodToken), ok(goodUser), ok(goodMember), nil},
		"member without pending":        {ok(goodToken), ok(goodUser), ok(`{"user":{"id":"7"}}`), nil},
		"rules pending":                 {ok(goodToken), ok(goodUser), ok(`{"user":{"id":"7"},"pending":true}`), ErrRulesPending},
		"unknown guild":                 {ok(goodToken), ok(goodUser), reply{404, `{"message":"Unknown Guild","code":10004}`}, ErrNotMember},
		"unknown member":                {ok(goodToken), ok(goodUser), reply{404, `{"message":"Unknown Member","code":10007}`}, ErrNotMember},
		"missing access":                {ok(goodToken), ok(goodUser), reply{403, `{"message":"Missing Access","code":50001}`}, ErrUnavailable},
		"blocked by a proxy":            {ok(goodToken), ok(goodUser), reply{403, `<html>blocked</html>`}, ErrUnavailable},
		"member token refused":          {ok(goodToken), ok(goodUser), reply{401, `{"code":0}`}, ErrUnavailable},
		"member rate limited":           {ok(goodToken), ok(goodUser), reply{429, `{"retry_after":1.5}`}, ErrUnavailable},
		"member is someone else":        {ok(goodToken), ok(goodUser), ok(`{"user":{"id":"8"}}`), ErrUnavailable},
		"member without user":           {ok(goodToken), ok(goodUser), ok(`{}`), ErrUnavailable},
		"member is not JSON":            {ok(goodToken), ok(goodUser), ok(`<html>`), ErrUnavailable},
		"user without id":               {ok(goodToken), ok(`{}`), ok(`{}`), ErrUnavailable},
		"user fails":                    {ok(goodToken), reply{500, ``}, ok(goodMember), ErrUnavailable},
		"code refused":                  {reply{400, `{"error":"invalid_grant"}`}, ok(goodUser), ok(goodMember), ErrCodeRefused},
		"our credentials are wrong":     {reply{401, `{"error":"invalid_client"}`}, ok(goodUser), ok(goodMember), ErrUnavailable},
		"token endpoint is unavailable": {reply{503, ``}, ok(goodUser), ok(goodMember), ErrUnavailable},
		"token comes empty":             {ok(`{}`), ok(goodUser), ok(goodMember), ErrUnavailable},
	} {
		t.Run(name, func(t *testing.T) {
			person, err := discordAnswering(t, test.token, test.user, test.member).Identify(t.Context(), "secret-code")
			if !errors.Is(err, test.want) {
				t.Fatalf("err = %v, want %v", err, test.want)
			}
			if test.want != nil && person != (Person{}) {
				t.Errorf("a refused login returned %+v", person)
			}
			if test.want == nil && (person.ID != "7" || person.Username != "maria" || person.DisplayName != "Maria Silva" || *person.Avatar != "abc") {
				t.Errorf("unexpected person: %+v", person)
			}
			if err != nil && strings.Contains(err.Error(), "secret") {
				t.Errorf("the error shows a secret: %v", err)
			}
		})
	}
}

func TestIdentifyUsesTheUsernameWithoutADisplayName(t *testing.T) {
	user := reply{http.StatusOK, `{"id":"7","username":"maria","global_name":null,"avatar":null}`}
	person, err := discordAnswering(t, reply{200, goodToken}, user, reply{200, goodMember}).Identify(t.Context(), "secret-code")
	if err != nil {
		t.Fatal(err)
	}
	if person.DisplayName != "maria" || person.Avatar != nil {
		t.Errorf("unexpected person: %+v", person)
	}
}

func TestIdentifyStopsAtTheDeadlineWithoutShowingSecrets(t *testing.T) {
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { <-release }))
	defer server.Close()
	defer close(release)
	ctx, cancel := context.WithTimeout(t.Context(), 50*time.Millisecond)
	defer cancel()

	_, err := clientFor(server.URL).Identify(ctx, "secret-code")
	if !errors.Is(err, ErrUnavailable) {
		t.Fatalf("err = %v, want %v", err, ErrUnavailable)
	}
	if strings.Contains(err.Error(), "secret") {
		t.Errorf("the error shows a secret: %v", err)
	}
}
