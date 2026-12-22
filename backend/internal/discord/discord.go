// Package discord tells who a person is and whether they belong to the community server.
package discord

import (
	"errors"
	"net/url"
)

// Person is a confirmed member of the community server.
type Person struct {
	ID          string
	Username    string
	DisplayName string
	Avatar      *string
}

var (
	ErrCodeRefused  = errors.New("discord refused the code")
	ErrNotMember    = errors.New("not a member of the server")
	ErrRulesPending = errors.New("server rules not accepted yet")
	ErrUnavailable  = errors.New("discord unavailable")
)

// AvatarURL returns nil for people who never set a picture.
func AvatarURL(personID string, avatar *string) *string {
	if avatar == nil {
		return nil
	}
	address := "https://cdn.discordapp.com/avatars/" + url.PathEscape(personID) + "/" + url.PathEscape(*avatar) + ".png"
	return &address
}
