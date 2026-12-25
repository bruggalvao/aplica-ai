package profile_test

import (
	"net/http"
	"regexp"
	"slices"
	"strings"
	"testing"

	"golang.org/x/text/unicode/norm"
)

type role struct {
	ID    string   `json:"id"`
	Name  string   `json:"nome"`
	Area  string   `json:"area"`
	Names []string `json:"nomes"`
}

func listRoles(t *testing.T) []role {
	t.Helper()
	response := newAPI(t).join(t, "maria").do(http.MethodGet, rolesPath, "")
	if got := response.Header.Get("Cache-Control"); got != "no-store" {
		t.Errorf("Cache-Control = %q", got)
	}
	return want[struct {
		Roles []role `json:"cargos"`
	}](t, response, http.StatusOK).Roles
}

// The user approved exactly these 41 roles.
func TestListHasTheApprovedRoles(t *testing.T) {
	roles := listRoles(t)
	areas := map[string]int{}
	ids := map[string]bool{}
	for _, r := range roles {
		areas[r.Area]++
		if ids[r.ID] || !regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`).MatchString(r.ID) {
			t.Errorf("the id %q is repeated or malformed", r.ID)
		}
		ids[r.ID] = true
		if r.Name == "" || len(r.Names) == 0 {
			t.Errorf("%s has no name to show or to search", r.ID)
		}
	}
	if len(roles) != 41 || areas["desenvolvimento"] != 20 || areas["dados"] != 10 || areas["gestao"] != 11 {
		t.Errorf("got %d roles: %v", len(roles), areas)
	}
}

// A name in two roles would make one job match both, and the message about a repeated role would name the wrong one.
func TestNoNameBelongsToTwoRoles(t *testing.T) {
	owner := map[string]string{}
	for _, r := range listRoles(t) {
		for _, name := range append([]string{r.Name}, r.Names...) {
			plain := strings.Map(func(c rune) rune {
				if strings.ContainsRune("abcdefghijklmnopqrstuvwxyz0123456789#+", c) {
					return c
				}
				return -1
			}, norm.NFD.String(strings.ToLower(name)))
			if other, taken := owner[plain]; taken && other != r.ID {
				t.Errorf("%q is in %s and %s", name, other, r.ID)
			}
			owner[plain] = r.ID
		}
	}
}

func TestRolesCarryTheNamesTheSearchLooksFor(t *testing.T) {
	for _, r := range listRoles(t) {
		switch r.ID {
		case "ml-engineer":
			for _, name := range []string{"ML Engineer", "Machine Learning Engineer", "Engenheiro de Machine Learning"} {
				if !slices.Contains(r.Names, name) {
					t.Errorf("ML Engineer does not look for %q", name)
				}
			}
		case "diretor":
			// Alone, it would also bring directors of sales and finance.
			if slices.Contains(r.Names, "Diretor") {
				t.Error("the search would look for Diretor alone")
			}
		}
	}
}
