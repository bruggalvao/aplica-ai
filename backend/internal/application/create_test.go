package application_test

import (
	"net/http"
	"reflect"
	"strings"
	"sync"
	"testing"
)

const valid = `{"empresa":"Acme","cargo":"Dev","plataforma":"Gupy"}`

func TestCreatedApplicationIsSavedAndListed(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	created := maria.create("  Acme São Paulo ", "\tDev Backend ", "Gupy")

	expected := application{
		ID: created.ID, Company: "Acme São Paulo", Role: "Dev Backend", Platform: "Gupy", Stage: "enviada",
		Keywords: []string{}, History: []step{{"enviada", created.SentAt}}, SentAt: created.SentAt, UpdatedAt: created.SentAt,
	}
	if created.SentAt == 0 || !reflect.DeepEqual(created, expected) {
		t.Errorf("created %+v, want %+v", created, expected)
	}
	if shown := maria.show(created.ID); !reflect.DeepEqual(shown, created) {
		t.Errorf("shown %+v, want %+v", shown, created)
	}
	if listed := maria.list(""); len(listed.Items) != 1 || !reflect.DeepEqual(listed.Items[0], created) {
		t.Errorf("listed %+v, want only %+v", listed.Items, created)
	}
}

func TestSameSendingArrivingTwiceKeepsOneApplication(t *testing.T) {
	api := newAPI(t)
	maria, joao := api.login(t, "maria"), api.login(t, "joao")

	first := want[application](t, maria.post(valid, "same"), http.StatusCreated)
	again := want[application](t, maria.post(`{"empresa":" Acme ","cargo":"Dev","plataforma":"Gupy"}`, "same"), http.StatusOK)
	if !reflect.DeepEqual(again, first) {
		t.Errorf("the second sending returned %+v, want %+v", again, first)
	}
	api.wantStored(t, 1, 1)

	if other := want[application](t, joao.post(valid, "same"), http.StatusCreated); other.ID == first.ID {
		t.Error("another account got the same application")
	}
}

func TestSimultaneousSendingsKeepOneApplication(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	const total = 10
	statuses := make([]int, total)
	var group sync.WaitGroup
	for i := range total {
		group.Go(func() { statuses[i] = maria.post(valid, "same").StatusCode })
	}
	group.Wait()

	created := 0
	for _, status := range statuses {
		switch status {
		case http.StatusCreated:
			created++
		case http.StatusOK:
		default:
			t.Errorf("a sending answered %d", status)
		}
	}
	if created != 1 {
		t.Errorf("%d sendings created an application", created)
	}
	api.wantStored(t, 1, 1)
}

func TestReusedKeyWithOtherDataIsRefused(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	first := want[application](t, maria.post(valid, "same"), http.StatusCreated)
	for field, body := range map[string]string{
		"company":  `{"empresa":"Outra","cargo":"Dev","plataforma":"Gupy"}`,
		"role":     `{"empresa":"Acme","cargo":"Outro","plataforma":"Gupy"}`,
		"platform": `{"empresa":"Acme","cargo":"Dev","plataforma":"Lever"}`,
	} {
		t.Run(field, func(t *testing.T) {
			wantProblem(t, maria.post(body, "same"), http.StatusConflict, "conflito")
		})
	}
	api.wantStored(t, 1, 1)
	if shown := maria.show(first.ID); !reflect.DeepEqual(shown, first) {
		t.Errorf("the first application changed to %+v", shown)
	}
}

func TestWrongFieldsAreNamedAndNothingIsSaved(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	long := strings.Repeat("ã", 201)
	for name, test := range map[string]struct {
		body   string
		fields []string
	}{
		"nothing sent":      {`{}`, []string{"empresa", "cargo", "plataforma"}},
		"no company":        {`{"cargo":"Dev","plataforma":"Gupy"}`, []string{"empresa"}},
		"null company":      {`{"empresa":null,"cargo":"Dev","plataforma":"Gupy"}`, []string{"empresa"}},
		"blank role":        {`{"empresa":"Acme","cargo":"  ","plataforma":"Gupy"}`, []string{"cargo"}},
		"long company":      {`{"empresa":"` + long + `","cargo":"Dev","plataforma":"Gupy"}`, []string{"empresa"}},
		"control character": {`{"empresa":"Ac\u0000me","cargo":"Dev\nOps","plataforma":"Gupy"}`, []string{"empresa", "cargo"}},
		"two wrong types":   {`{"empresa":1,"cargo":["Dev"],"plataforma":"Gupy"}`, []string{"empresa", "cargo"}},
		"unknown platform":  {`{"empresa":"Acme","cargo":"Dev","plataforma":"gupy"}`, []string{"plataforma"}},
		"unknown stage":     {`{"empresa":"Acme","cargo":"Dev","plataforma":"Gupy","etapa":"contratada"}`, []string{"etapa"}},
		"later stage":       {`{"empresa":"Acme","cargo":"Dev","plataforma":"Gupy","etapa":"oferta"}`, []string{"etapa"}},
	} {
		t.Run(name, func(t *testing.T) {
			wantProblem(t, maria.post(test.body, newKey()), http.StatusUnprocessableEntity, "validacao_falhou", test.fields...)
		})
	}
	api.wantStored(t, 0, 0)

	if longest := maria.create(long[:400], "Dev", "Gupy"); longest.Company != long[:400] {
		t.Error("200 accented characters were not kept")
	}
}

func TestUnreadableRequestsSaveNothing(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	for name, body := range map[string]string{
		"empty":       "",
		"not JSON":    "empresa=Acme",
		"cut short":   valid[:20],
		"not objects": `[` + valid + `]`,
		"two objects": valid + valid,
	} {
		t.Run(name, func(t *testing.T) {
			wantProblem(t, maria.post(body, newKey()), http.StatusBadRequest, "dados_invalidos")
		})
	}
	for name, key := range map[string]string{
		"missing key":     "",
		"key with space":  "a b",
		"key with accent": "chavé",
		"long key":        strings.Repeat("k", 201),
	} {
		t.Run(name, func(t *testing.T) {
			wantProblem(t, maria.post(valid, key), http.StatusBadRequest, "dados_invalidos", "Idempotency-Key")
		})
	}
	padded := valid + strings.Repeat(" ", 128<<10-len(valid))
	wantProblem(t, maria.post(padded+" ", newKey()), http.StatusRequestEntityTooLarge, "pedido_grande")
	api.wantStored(t, 0, 0)

	want[application](t, maria.post(padded, strings.Repeat("k", 200)), http.StatusCreated)
}

func TestGeneratedFieldsAndOwnerInTheBodyAreIgnored(t *testing.T) {
	api := newAPI(t)
	maria, joao := api.login(t, "maria"), api.login(t, "joao")
	owner := want[struct {
		ID string `json:"id"`
	}](t, joao.do(http.MethodGet, "/v1/account", ""), http.StatusOK).ID
	body := `{"empresa":"Acme","cargo":"Dev","plataforma":"Gupy","etapa":"enviada","id":"x","notas":"x","arquivada":true,
		"enviadaEm":1,"aderencia":9,"usuarioId":"` + owner + `","account_id":"` + owner + `"}`
	created := want[application](t, maria.post(body, newKey()), http.StatusCreated)
	if created.ID == "x" || created.Notes != "" || created.Archived || created.SentAt == 1 || created.Fit != nil {
		t.Errorf("the body chose generated fields: %+v", created)
	}
	if len(joao.list("").Items) != 0 || len(maria.list("").Items) != 1 {
		t.Error("the body chose the owner")
	}
}

func TestAccountsDoNotSeeEachOther(t *testing.T) {
	api := newAPI(t)
	maria, joao := api.login(t, "maria"), api.login(t, "joao")
	hers := maria.create("Acme", "Dev", "Gupy")
	his := joao.create("Globex", "Dev", "Lever")

	for _, test := range []struct {
		person *person
		only   application
	}{{maria, hers}, {joao, his}} {
		listed := test.person.list("")
		if listed.Total != 1 || len(listed.Items) != 1 || listed.Items[0].ID != test.only.ID {
			t.Errorf("listed %+v, want only %s", listed, test.only.Company)
		}
	}
	for name, id := range map[string]string{
		"someone else's": hers.ID,
		"unknown":        "00000000-0000-7000-8000-000000000000",
		"malformed":      "x",
	} {
		t.Run(name, func(t *testing.T) {
			wantProblem(t, joao.do(http.MethodGet, path+"/"+id, ""), http.StatusNotFound, "nao_encontrado")
		})
	}
}

func TestApplicationsNeedASessionAndTheSameSite(t *testing.T) {
	api := newAPI(t)
	visitor, maria := &person{t: t, api: api}, api.login(t, "maria")
	id := maria.create("Acme", "Dev", "Gupy").ID
	wantProblem(t, visitor.do(http.MethodGet, path, ""), http.StatusUnauthorized, "sem_sessao")
	wantProblem(t, visitor.do(http.MethodGet, path+"/"+id, ""), http.StatusUnauthorized, "sem_sessao")
	wantProblem(t, visitor.post(valid, newKey()), http.StatusUnauthorized, "sem_sessao")

	elsewhere := maria.do(http.MethodPost, path, valid, "Idempotency-Key", newKey(), "Origin", "https://outro.test", "Sec-Fetch-Site", "cross-site")
	wantProblem(t, elsewhere, http.StatusForbidden, "origem_recusada")
	api.wantStored(t, 1, 1)
}

func TestLogsHoldNothingThePersonWrote(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	body := `{"empresa":"segredo-empresa","cargo":"segredo-cargo","plataforma":"Gupy"}`
	created := want[application](t, maria.post(body, "segredo-chave"), http.StatusCreated)
	want[application](t, maria.writeNotes(created, "segredo-notas"), http.StatusOK)
	maria.writeNotes(created, "segredo-notas")
	maria.post(`{"empresa":"segredo-outra","cargo":"segredo-cargo","plataforma":"Gupy"}`, "segredo-chave")
	maria.post(`{"empresa":"segredo-empresa","plataforma":"segredo-plataforma"}`, "segredo-chave")
	maria.do(http.MethodGet, path+"?busca=segredo-busca", "")

	if _, err := api.pool.Exec(t.Context(), "ALTER TABLE application ADD CHECK (company <> 'segredo-falha' AND notes <> 'segredo-falha')"); err != nil {
		t.Fatal(err)
	}
	wantProblem(t, maria.writeNotes(maria.show(created.ID), "segredo-falha"), http.StatusInternalServerError, "erro_interno")
	failed := maria.post(`{"empresa":"segredo-falha","cargo":"segredo-cargo","plataforma":"Gupy"}`, "segredo-chave-2")
	wantProblem(t, failed, http.StatusInternalServerError, "erro_interno")

	if logs := api.logs.String(); strings.Contains(logs, "segredo") || !strings.Contains(logs, "o pedido falhou") {
		t.Errorf("the logs show what the person wrote, or miss the failure:\n%s", logs)
	}
}
