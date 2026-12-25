package profile

import (
	_ "embed"
	"encoding/json"
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

//go:embed roles.json
var rolesFile []byte

// role is a kind of job from the list. Its ID is saved in profiles: it never changes meaning nor names another role.
type role struct {
	ID   string `json:"id"`
	Name string `json:"nome"`
	Area string `json:"area"`
	// Names are what the search looks for.
	Names []string `json:"nomes"`
	// Retired roles leave the list, but stay valid for who already chose them.
	Retired bool `json:"aposentado,omitempty"`
}

type catalog struct {
	listed []role
	ids    map[string]bool
	// byName finds the listed role that has a name, however it is written.
	byName map[string]string
}

// parseRoles panics on a broken file: it is part of the program, and the tests read it.
func parseRoles(file []byte) catalog {
	var all []role
	if err := json.Unmarshal(file, &all); err != nil {
		panic("roles.json: " + err.Error())
	}
	c := catalog{ids: map[string]bool{}, byName: map[string]string{}}
	for _, r := range all {
		c.ids[r.ID] = true
		if r.Retired {
			continue
		}
		c.listed = append(c.listed, r)
		c.byName[plain(r.Name)] = r.Name
		for _, name := range r.Names {
			c.byName[plain(name)] = r.Name
		}
	}
	return c
}

// plain drops accents, case, spaces and punctuation, so the same role is found however it is written.
// It keeps # and +, which are all that tells C, C# and C++ apart.
func plain(name string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsNumber(r) || r == '#' || r == '+' {
			return r
		}
		return -1
	}, norm.NFD.String(strings.ToLower(name)))
}
