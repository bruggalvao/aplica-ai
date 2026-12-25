package profile

import (
	"slices"
	"testing"

	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

// A role that leaves the list must not break who already chose it.
func TestRetiredRoleLeavesTheListAndStaysValid(t *testing.T) {
	roles := parseRoles([]byte(`[
		{"id": "webmaster", "nome": "Webmaster", "area": "desenvolvimento", "nomes": ["Webmaster"], "aposentado": true},
		{"id": "sre", "nome": "SRE", "area": "desenvolvimento", "nomes": ["SRE"]}
	]`))
	if len(roles.listed) != 1 || roles.listed[0].ID != "sre" {
		t.Errorf("the list shows %+v", roles.listed)
	}
	body := request.Fields{
		"cargos": []byte(`["webmaster"]`), "cargos_proprios": []byte(`[]`), "niveis": []byte(`["pleno"]`),
		"modalidades": []byte(`["remoto"]`), "aceita_exterior": []byte(`false`), "cidade": []byte(`""`), "horarios": []byte(`[8]`),
	}
	input, wrong := roles.read(body)
	if len(wrong) != 0 || !slices.Equal(input.Roles, []string{"webmaster"}) {
		t.Errorf("got %v refusing %v", input.Roles, wrong)
	}
	// It cannot be picked anymore, so typing it is the only way.
	body["cargos"], body["cargos_proprios"] = []byte(`[]`), []byte(`["Webmaster"]`)
	if _, wrong := roles.read(body); len(wrong) != 0 {
		t.Errorf("typing the retired role was refused: %v", wrong)
	}
}
