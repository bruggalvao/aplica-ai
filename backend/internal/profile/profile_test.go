package profile_test

import (
	"io"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestWhoNeverSavedGetsTheDefaults(t *testing.T) {
	got := newAPI(t).join(t, "maria").read()
	want := profile{Roles: []string{}, CustomRoles: []string{}, Levels: []string{}, WorkModes: []string{}, SearchHours: []int{8, 18}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got %+v, want %+v", got, want)
	}
}

func TestSavedProfileIsTheSameOnAnotherDevice(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	before := time.Now().Add(-time.Second)
	saved := maria.save(map[string]any{
		"cargos":          []string{"ml-engineer", "tech-lead"},
		"cargos_proprios": []string{"  Engenheira   de Visão 🤖 "},
		"niveis":          []string{"senior", "pleno"},
		"modalidades":     []string{"hibrido", "remoto"},
		"aceita_exterior": true,
		"cidade":          " São Paulo ",
		"horarios":        []int{19, 7},
	})
	if saved.SavedAt == nil {
		t.Fatal("the answer does not say when it was saved")
	}
	at, err := time.Parse(time.RFC3339, *saved.SavedAt)
	if err != nil || at.Before(before) || at.After(time.Now().Add(time.Second)) {
		t.Errorf("saved at %s (%v)", *saved.SavedAt, err)
	}
	want := profile{
		Roles:         []string{"ml-engineer", "tech-lead"},
		CustomRoles:   []string{"Engenheira de Visão 🤖"},
		Levels:        []string{"senior", "pleno"},
		WorkModes:     []string{"hibrido", "remoto"},
		AcceptsAbroad: true,
		City:          "São Paulo",
		SearchHours:   []int{7, 19},
		SavedAt:       saved.SavedAt,
	}
	if !reflect.DeepEqual(saved, want) {
		t.Errorf("got %+v, want %+v", saved, want)
	}
	if other := api.login(t, "maria").read(); !reflect.DeepEqual(other, want) {
		t.Errorf("another device sees %+v, want %+v", other, want)
	}
}

func TestSavingAgainReplacesEverything(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	maria.save(valid(map[string]any{
		"cargos_proprios": []string{"Pesquisadora"}, "modalidades": []string{"presencial"},
		"cidade": "Recife", "aceita_exterior": true, "horarios": []int{5},
	}))
	second := valid(map[string]any{"cargos": []string{}, "cargos_proprios": []string{"Analista de Fraude"}, "niveis": []string{"junior"}})
	for range 2 {
		maria.save(second)
		got := maria.read()
		got.SavedAt = nil
		want := profile{
			Roles: []string{}, CustomRoles: []string{"Analista de Fraude"}, Levels: []string{"junior"},
			WorkModes: []string{"remoto"}, SearchHours: []int{8, 18},
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("got %+v, want %+v", got, want)
		}
	}
	var rows int
	if err := api.pool.QueryRow(t.Context(), `SELECT count(*) FROM profile`).Scan(&rows); err != nil || rows != 1 {
		t.Errorf("%d rows (%v), want 1", rows, err)
	}
}

func TestEverythingMissingIsSaidAtOnce(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	all := []string{"cargos", "cargos_proprios", "niveis", "modalidades", "aceita_exterior", "cidade", "horarios"}
	wantProblem(t, maria.do(http.MethodPut, profilePath, `{}`), http.StatusUnprocessableEntity, "validacao_falhou", all...)
	wrongTypes := `{"cargos":"x","cargos_proprios":[1],"niveis":null,"modalidades":{},"aceita_exterior":"sim","cidade":5,"horarios":"8"}`
	wantProblem(t, maria.do(http.MethodPut, profilePath, wrongTypes), http.StatusUnprocessableEntity, "validacao_falhou", all...)

	empty := valid(map[string]any{"cargos": []string{}, "niveis": []string{}, "modalidades": []string{}, "horarios": []int{}})
	wantProblem(t, maria.put(empty), http.StatusUnprocessableEntity, "validacao_falhou", "cargos", "niveis", "modalidades", "horarios")
	noCity := valid(map[string]any{"cargos": []string{}, "niveis": []string{}, "modalidades": []string{"remoto", "hibrido"}})
	wantProblem(t, maria.put(noCity), http.StatusUnprocessableEntity, "validacao_falhou", "cargos", "niveis", "cidade")

	if got := maria.read(); got.SavedAt != nil {
		t.Errorf("a refused profile was saved: %+v", got)
	}
}

func custom(names ...string) map[string]any { return map[string]any{"cargos_proprios": names} }

func TestRefusedValuesNameTheirField(t *testing.T) {
	maria := newAPI(t).join(t, "maria")
	saved := maria.save(valid(nil))
	tenRoles := []string{
		"engenheiro-de-dados", "cientista-de-dados", "analista-de-dados", "ml-engineer", "mlops",
		"engenheiro-de-ia", "analytics-engineer", "analista-de-bi", "arquiteto-de-dados", "tech-lead",
	}
	for name, c := range map[string]struct {
		changes map[string]any
		field   string
	}{
		"unknown role":            {map[string]any{"cargos": []string{"astronauta"}}, "cargos"},
		"name instead of id":      {map[string]any{"cargos": []string{"ML Engineer"}}, "cargos"},
		"repeated role":           {map[string]any{"cargos": []string{"mlops", "mlops"}}, "cargos"},
		"eleven roles":            {map[string]any{"cargos": append(slices.Clone(tenRoles), "diretor")}, "cargos"},
		"eleven with a typed one": {map[string]any{"cargos": tenRoles, "cargos_proprios": []string{"Pesquisadora"}}, "cargos"},
		"six typed roles":         {custom("Aa", "Bb", "Cc", "Dd", "Ee", "Ff"), "cargos_proprios"},
		"only spaces":             {custom("   "), "cargos_proprios"},
		"one letter":              {custom(" a "), "cargos_proprios"},
		"only punctuation":        {custom("--!"), "cargos_proprios"},
		"61 letters":              {custom(strings.Repeat("é", 61)), "cargos_proprios"},
		"two lines":               {custom("Analista\nde Fraude"), "cargos_proprios"},
		"zero character":          {custom("Analista\x00"), "cargos_proprios"},
		"repeated typed role":     {custom("Analista de Fraude", "ANALISTA-de fraudé"), "cargos_proprios"},
		"unknown level":           {map[string]any{"niveis": []string{"estagio"}}, "niveis"},
		"repeated level":          {map[string]any{"niveis": []string{"pleno", "pleno"}}, "niveis"},
		"unknown work mode":       {map[string]any{"modalidades": []string{"remoto", "lua"}}, "modalidades"},
		"repeated work mode":      {map[string]any{"modalidades": []string{"remoto", "remoto"}}, "modalidades"},
		"on site without city":    {map[string]any{"modalidades": []string{"presencial"}, "cidade": "  "}, "cidade"},
		"city of punctuation":     {map[string]any{"modalidades": []string{"presencial"}, "cidade": "..."}, "cidade"},
		"city with 81 letters":    {map[string]any{"cidade": strings.Repeat("ã", 81)}, "cidade"},
		"city in two lines":       {map[string]any{"cidade": "São\nPaulo"}, "cidade"},
		"half hour":               {map[string]any{"horarios": []float64{8.5}}, "horarios"},
		"hour as text":            {map[string]any{"horarios": []string{"8"}}, "horarios"},
		"null hour":               {map[string]any{"horarios": []any{nil}}, "horarios"},
		"hour 24":                 {map[string]any{"horarios": []int{24}}, "horarios"},
		"negative hour":           {map[string]any{"horarios": []int{-1}}, "horarios"},
		"hour beyond the column":  {map[string]any{"horarios": []int{65544}}, "horarios"},
		"repeated hour":           {map[string]any{"horarios": []int{8, 8}}, "horarios"},
		"three hours":             {map[string]any{"horarios": []int{8, 12, 18}}, "horarios"},
	} {
		t.Run(name, func(t *testing.T) {
			as := &person{t, maria.api, maria.cookies}
			wantProblem(t, as.put(valid(c.changes)), http.StatusUnprocessableEntity, "validacao_falhou", c.field)
		})
	}
	if got := maria.read(); !reflect.DeepEqual(got, saved) {
		t.Errorf("a refused save changed the profile: %+v, want %+v", got, saved)
	}
}

func TestValuesAtTheLimitAreSaved(t *testing.T) {
	maria := newAPI(t).join(t, "maria")
	for name, changes := range map[string]map[string]any{
		"ten roles, five typed": {
			"cargos":          []string{"mlops", "tech-lead", "diretor", "sre", "product-owner"},
			"cargos_proprios": []string{"Aa", "Bb", "Cc", "Dd", strings.Repeat("é", 60)},
		},
		"only a typed role":           {"cargos": []string{}, "cargos_proprios": []string{"QA"}},
		"C, C++ and C# are different": custom("Desenvolvedor C", "Desenvolvedor C++"),
		"first and last hours":        {"horarios": []int{0, 23}},
		"one hour":                    {"horarios": []int{12}},
		"city with 80 letters":        {"modalidades": []string{"presencial"}, "cidade": strings.Repeat("ã", 80)},
		"city while only remote":      {"cidade": "Natal"},
		"abroad without remote":       {"modalidades": []string{"hibrido"}, "cidade": "Natal", "aceita_exterior": true},
	} {
		t.Run(name, func(t *testing.T) {
			as := &person{t, maria.api, maria.cookies}
			body := valid(changes)
			got := as.save(body)
			sent := profile{
				Roles: body["cargos"].([]string), CustomRoles: body["cargos_proprios"].([]string),
				Levels: body["niveis"].([]string), WorkModes: body["modalidades"].([]string),
				AcceptsAbroad: body["aceita_exterior"].(bool), City: body["cidade"].(string),
				SearchHours: body["horarios"].([]int), SavedAt: got.SavedAt,
			}
			if !reflect.DeepEqual(got, sent) {
				t.Errorf("got %+v, want %+v", got, sent)
			}
		})
	}
}

// Typing a role that the list has would lose its similar names, so the answer says which one to pick.
func TestTypedRoleThatIsInTheListSaysWhichOne(t *testing.T) {
	maria := newAPI(t).join(t, "maria")
	for typed, name := range map[string]string{
		"machine-learning engineer":            "ML Engineer",
		"Engenheiro de Aprendizado de Maquina": "ML Engineer",
		"Diretor":                              "Diretor",
		"desenvolvedor c#":                     "Desenvolvedor .NET",
		"Full-Stack Developer":                 "Desenvolvedor Full Stack",
	} {
		messages := wantProblem(t, maria.put(valid(custom(typed))), http.StatusUnprocessableEntity, "validacao_falhou", "cargos_proprios")
		if want := "Este cargo já está na lista: " + name + "."; messages["cargos_proprios"] != want {
			t.Errorf("%s: got %q, want %q", typed, messages["cargos_proprios"], want)
		}
	}
}

// Not even the owner has a way to another person's profile.
func TestEachPersonOnlyReachesTheirOwnProfile(t *testing.T) {
	api := newAPI(t)
	owner, maria, bia := api.join(t, "dona"), api.join(t, "maria"), api.join(t, "bia")
	api.exec(t, `UPDATE account SET owner = true WHERE email = 'dona@exemplo.com'`)
	var mariaID string
	if err := api.pool.QueryRow(t.Context(), `SELECT id FROM account WHERE email = 'maria@exemplo.com'`).Scan(&mariaID); err != nil {
		t.Fatal(err)
	}
	saved := maria.save(valid(map[string]any{"cidade": "Olinda"}))

	for _, other := range []*person{owner, bia} {
		if got := other.read(); got.SavedAt != nil || got.City != "" {
			t.Errorf("someone else reads %+v", got)
		}
		target := profilePath + "?account_id=" + mariaID + "&id=" + mariaID
		if got := want[profile](t, other.do(http.MethodGet, target, ""), http.StatusOK); got.SavedAt != nil {
			t.Errorf("asking for Maria's id gives %+v", got)
		}
		body := toJSON(t, valid(map[string]any{"cidade": "Natal", "account_id": mariaID, "id": mariaID}))
		want[profile](t, other.do(http.MethodPut, target, body), http.StatusOK)
	}
	if got := maria.read(); !reflect.DeepEqual(got, saved) {
		t.Errorf("Maria's profile became %+v, want %+v", got, saved)
	}
}

func TestOnlyALiveSessionOfThisSiteGetsIn(t *testing.T) {
	api := newAPI(t)
	maria, visitor := api.join(t, "maria"), &person{t: t, api: api}
	body := toJSON(t, valid(nil))
	noStore := func(response *http.Response) *http.Response {
		t.Helper()
		if got := response.Header.Get("Cache-Control"); got != "no-store" {
			t.Errorf("%d with Cache-Control %q", response.StatusCode, got)
		}
		return response
	}
	refused := func(who *person) {
		t.Helper()
		wantProblem(t, noStore(who.do(http.MethodGet, rolesPath, "")), http.StatusUnauthorized, "sem_sessao")
		wantProblem(t, noStore(who.do(http.MethodGet, profilePath, "")), http.StatusUnauthorized, "sem_sessao")
		wantProblem(t, noStore(who.do(http.MethodPut, profilePath, body)), http.StatusUnauthorized, "sem_sessao")
	}
	refused(visitor)
	response := maria.do(http.MethodPut, profilePath, body, "Origin", "https://evil.test", "Sec-Fetch-Site", "cross-site")
	wantProblem(t, noStore(response), http.StatusForbidden, "origem_recusada")
	if got := maria.read(); got.SavedAt != nil {
		t.Error("another website saved a profile")
	}
	want[profile](t, noStore(maria.do(http.MethodPut, profilePath, body)), http.StatusOK)
	want[profile](t, noStore(maria.do(http.MethodGet, profilePath, "")), http.StatusOK)

	api.exec(t, `UPDATE account SET blocked_at = now()`)
	refused(maria)
}

func TestUnreadableBodiesAreRefused(t *testing.T) {
	maria := newAPI(t).join(t, "maria")
	for _, body := range []string{"", "{", "[]", `"x"`} {
		wantProblem(t, maria.do(http.MethodPut, profilePath, body), http.StatusBadRequest, "dados_invalidos")
	}
	huge := `{"cidade":"` + strings.Repeat("a", 128<<10) + `"}`
	wantProblem(t, maria.do(http.MethodPut, profilePath, huge), http.StatusRequestEntityTooLarge, "pedido_grande")
}

// What a person looks for is personal: neither a save, a refusal nor a failure may leave it in the log.
func TestLogNeverShowsWhatThePersonLooksFor(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	secret := map[string]any{"cargos_proprios": []string{"Cargo Sigiloso"}, "cidade": "Cidade Sigilosa", "horarios": []int{3}}
	maria.save(valid(secret))
	secret["horarios"] = []int{77}
	wantProblem(t, maria.put(valid(secret)), http.StatusUnprocessableEntity, "validacao_falhou", "horarios")

	secret["horarios"] = []int{3}
	api.exec(t, `ALTER TABLE profile ADD CONSTRAINT refuse CHECK (city = '') NOT VALID`)
	wantProblem(t, maria.put(valid(secret)), http.StatusInternalServerError, "erro_interno")
	api.exec(t, `ALTER TABLE profile RENAME TO gone`)
	wantProblem(t, maria.do(http.MethodGet, profilePath, ""), http.StatusInternalServerError, "erro_interno")

	logs, err := io.ReadAll(api.logs)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(logs), "o pedido falhou") {
		t.Error("the failure is not in the log")
	}
	for _, private := range []string{"Sigilos", "ml-engineer", "horarios"} {
		if strings.Contains(string(logs), private) {
			t.Errorf("the log shows %q", private)
		}
	}
}
