// Package emailaddress is the one rule for an email that may get an account: the invite and DONO_EMAIL use it.
package emailaddress

import (
	"net/mail"
	"strings"
)

const (
	// MaxBytes is the longest address an email server accepts.
	MaxBytes = 254
	// What a keyboard or a copy adds at the ends. Any other blank character stays, and is refused.
	commonSpaces = " \t\r\n"
)

// Clean takes the common spaces off the ends and reports whether what is left is only an address: no name, no
// list, no angle brackets. Only visible ASCII is accepted, because an invisible or lookalike character makes an
// address that reads as another one. It keeps the capitals: look before lowercasing, which turns the Kelvin
// sign into a plain "k".
func Clean(raw string) (address string, ok bool) {
	address = strings.Trim(raw, commonSpaces)
	if len(address) > MaxBytes || strings.ContainsFunc(address, func(r rune) bool { return r < '!' || r > '~' }) {
		return address, false
	}
	parsed, err := mail.ParseAddress(address)
	return address, err == nil && parsed.Address == address
}
