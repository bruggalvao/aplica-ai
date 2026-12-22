package auth_test

import (
	"testing"
	"time"
)

// The portal needs the email to show who is logged in, and needs to know the owner to show the invites.
func TestAccountTellsTheEmailAndWhoTheOwnerIs(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.browser(t)
	owner.mustCreate(ownerCode, goodSecret)
	api.invite(t, "ana@x.com", inviteToken, time.Hour)
	invited := api.browser(t)
	invited.mustCreate(inviteToken, goodSecret)
	discordOnly := api.browser(t)
	discordOnly.login(maria)

	for name, test := range map[string]struct {
		browser *browser
		email   string
		owner   bool
	}{
		"owner":        {owner, "dona@exemplo.com", true},
		"invited":      {invited, "ana@x.com", false},
		"discord only": {discordOnly, "", false},
	} {
		got := test.browser.account()
		var email string
		if got.Email != nil {
			email = *got.Email
		}
		if email != test.email || (got.Email == nil) != (test.email == "") || got.Owner != test.owner {
			t.Errorf("%s: email %q and owner %t, want %q and %t", name, email, got.Owner, test.email, test.owner)
		}
	}
}
