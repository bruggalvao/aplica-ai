package application_test

import (
	"fmt"
	"net/http"
	"testing"
)

type changeRequest struct{ method, target, body string }

// changesTo lists every way to change this application, all of them valid for its owner.
func changesTo(id string, current application) []changeRequest {
	last := current.History[len(current.History)-1].At
	return []changeRequest{
		{http.MethodPatch, path + "/" + id + "/stage", fmt.Sprintf(`{"etapa":"final","atualizadaEm":%d}`, current.UpdatedAt)},
		{http.MethodDelete, fmt.Sprintf("%s/%s/stages/%d", path, id, last), ""},
		{http.MethodPatch, path + "/" + id + "/notes", fmt.Sprintf(`{"notas":"Outra","atualizadaEm":%d}`, current.UpdatedAt)},
		{http.MethodPatch, path + "/" + id + "/archive", `{"arquivada":true}`},
	}
}

func TestOnlyTheOwnerChangesAnApplication(t *testing.T) {
	api := newAPI(t)
	maria, joao := api.login(t, "maria"), api.login(t, "joao")
	hers := maria.move(maria.create("Acme", "Dev", "Gupy"), "triagem")
	for _, id := range []string{hers.ID, "00000000-0000-7000-8000-000000000000", "x"} {
		for _, change := range changesTo(id, hers) {
			wantProblem(t, joao.do(change.method, change.target, change.body), http.StatusNotFound, "nao_encontrado")
		}
	}
	maria.wantUnchanged(hers)
}

func TestChangesNeedASessionAndTheSameSite(t *testing.T) {
	api := newAPI(t)
	visitor, maria := &person{t: t, api: api}, api.login(t, "maria")
	hers := maria.move(maria.create("Acme", "Dev", "Gupy"), "triagem")
	for _, change := range changesTo(hers.ID, hers) {
		wantProblem(t, visitor.do(change.method, change.target, change.body), http.StatusUnauthorized, "sem_sessao")
		elsewhere := maria.do(change.method, change.target, change.body, "Origin", "https://outro.test", "Sec-Fetch-Site", "cross-site")
		wantProblem(t, elsewhere, http.StatusForbidden, "origem_recusada")
	}
	maria.wantUnchanged(hers)
}
