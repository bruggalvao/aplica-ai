package discord

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
)

const (
	authorizeURL = "https://discord.com/oauth2/authorize"
	apiURL       = "https://discord.com/api/v10"
	scopes       = "identify guilds.members.read"
	// Discord may block clients that do not identify themselves this way.
	userAgent   = "DiscordBot (https://github.com/lucasmarujo/FastApply, 1.0)"
	maxResponse = 1 << 20

	codeUnknownGuild  = 10004
	codeUnknownMember = 10007
)

type Client struct {
	clientID     string
	clientSecret string
	serverID     string
	callbackURL  string
	apiURL       string
	http         *http.Client
}

func NewClient(clientID, clientSecret, serverID string, callbackURL *url.URL) *Client {
	return &Client{
		clientID:     clientID,
		clientSecret: clientSecret,
		serverID:     serverID,
		callbackURL:  callbackURL.String(),
		apiURL:       apiURL,
		http:         &http.Client{},
	}
}

func (c *Client) AuthorizeURL(state string) string {
	return authorizeURL + "?" + url.Values{
		"client_id":     {c.clientID},
		"redirect_uri":  {c.callbackURL},
		"response_type": {"code"},
		"scope":         {scopes},
		"state":         {state},
		"prompt":        {"none"},
	}.Encode()
}

// Identify only returns a Person when Discord itself confirms they are in the server.
// The access token is neither kept nor revoked: revoking would break another login the person has in progress.
func (c *Client) Identify(ctx context.Context, code string) (Person, error) {
	token, err := c.exchange(ctx, code)
	if err != nil {
		return Person{}, err
	}

	var user userResponse
	if failure, err := c.get(ctx, "/users/@me", token, &user); err != nil {
		return Person{}, err
	} else if failure != nil {
		return Person{}, failure.unavailable("who the person is")
	}
	if user.ID == "" || user.Username == "" {
		return Person{}, fmt.Errorf("%w: the person came without id or username", ErrUnavailable)
	}

	var member struct {
		User    userResponse `json:"user"`
		Pending bool         `json:"pending"`
	}
	if failure, err := c.get(ctx, "/users/@me/guilds/"+url.PathEscape(c.serverID)+"/member", token, &member); err != nil {
		return Person{}, err
	} else if failure != nil {
		if failure.isNotMember() {
			return Person{}, ErrNotMember
		}
		return Person{}, failure.unavailable("the membership")
	}
	if member.User.ID != user.ID {
		return Person{}, fmt.Errorf("%w: the member is not the person who logged in", ErrUnavailable)
	}
	if member.Pending {
		return Person{}, ErrRulesPending
	}

	person := Person{ID: user.ID, Username: user.Username, DisplayName: user.GlobalName, Avatar: user.Avatar}
	if person.DisplayName == "" {
		person.DisplayName = user.Username
	}
	return person, nil
}

type userResponse struct {
	ID         string  `json:"id"`
	Username   string  `json:"username"`
	GlobalName string  `json:"global_name"`
	Avatar     *string `json:"avatar"`
}

// refusal is an answer other than 200. It only carries what is safe to log.
type refusal struct {
	status int
	code   int
	oauth  string
}

func (r refusal) isNotMember() bool {
	return (r.status == http.StatusNotFound || r.status == http.StatusForbidden) &&
		(r.code == codeUnknownGuild || r.code == codeUnknownMember)
}

func (r refusal) unavailable(asking string) error {
	return fmt.Errorf("%w: asking for %s: status %d, code %d", ErrUnavailable, asking, r.status, r.code)
}

func (c *Client) exchange(ctx context.Context, code string) (token string, err error) {
	form := url.Values{"grant_type": {"authorization_code"}, "code": {code}, "redirect_uri": {c.callbackURL}}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, c.apiURL+"/oauth2/token", strings.NewReader(form.Encode()))
	if err != nil {
		return "", fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	request.SetBasicAuth(url.QueryEscape(c.clientID), url.QueryEscape(c.clientSecret))

	var answer struct {
		AccessToken string `json:"access_token"`
	}
	failure, err := c.send(request, &answer)
	if err != nil {
		return "", err
	}
	if failure != nil {
		// Any other error is our own configuration, and must not count against the person.
		if failure.oauth == "invalid_grant" {
			return "", ErrCodeRefused
		}
		return "", failure.unavailable("the token")
	}
	if answer.AccessToken == "" {
		return "", fmt.Errorf("%w: the token came empty", ErrUnavailable)
	}
	return answer.AccessToken, nil
}

func (c *Client) get(ctx context.Context, path, token string, answer any) (*refusal, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, c.apiURL+path, nil)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	request.Header.Set("Authorization", "Bearer "+token)
	return c.send(request, answer)
}

func (c *Client) send(request *http.Request, answer any) (*refusal, error) {
	request.Header.Set("User-Agent", userAgent)
	response, err := c.http.Do(request)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(io.LimitReader(response.Body, maxResponse))
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	if response.StatusCode != http.StatusOK {
		var details struct {
			Code  json.Number `json:"code"`
			Error string      `json:"error"`
		}
		_ = json.Unmarshal(body, &details) // a proxy may answer with HTML, and then only the status matters
		code, _ := details.Code.Int64()
		return &refusal{response.StatusCode, int(code), details.Error}, nil
	}
	if err := json.Unmarshal(body, answer); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrUnavailable, errors.New("the answer is not the expected JSON"))
	}
	return nil, nil
}
