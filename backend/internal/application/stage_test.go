package application_test

import (
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strconv"
	"sync"
	"testing"
)

func (p *person) patch(id, resource string, body map[string]any) *http.Response {
	p.t.Helper()
	return p.do(http.MethodPatch, path+"/"+id+"/"+resource, toJSON(p.t, body))
}

func (p *person) moveResponse(seen application, stage string) *http.Response {
	p.t.Helper()
	return p.patch(seen.ID, "stage", map[string]any{"etapa": stage, "atualizadaEm": seen.UpdatedAt})
}

func (p *person) move(seen application, stage string) application {
	p.t.Helper()
	return want[application](p.t, p.moveResponse(seen, stage), http.StatusOK)
}

func (p *person) undo(id string, at int64) *http.Response {
	p.t.Helper()
	return p.do(http.MethodDelete, path+"/"+id+"/stages/"+strconv.FormatInt(at, 10), "")
}

// wantUnchanged compares with what the API shows now.
func (p *person) wantUnchanged(before application) {
	p.t.Helper()
	if shown := p.show(before.ID); !reflect.DeepEqual(shown, before) {
		p.t.Errorf("the application is now %+v, want %+v", shown, before)
	}
}

func (a application) stages() []string {
	names := make([]string, len(a.History))
	for i, step := range a.History {
		names[i] = step.Stage
	}
	return names
}

func TestStageChangesAreKeptInOrder(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	screened := maria.move(maria.create("Acme", "Dev", "Gupy"), "triagem")
	technical := maria.move(screened, "tecnica")

	if !slices.Equal(technical.stages(), []string{"enviada", "triagem", "tecnica"}) || technical.Stage != "tecnica" {
		t.Errorf("the history is %v at %q", technical.stages(), technical.Stage)
	}
	if !slices.Equal(technical.History[:2], screened.History) {
		t.Errorf("the earlier history changed from %v to %v", screened.History, technical.History[:2])
	}
	for i := 1; i < len(technical.History); i++ {
		if technical.History[i].At <= technical.History[i-1].At {
			t.Errorf("the dates do not go up: %v", technical.History)
		}
	}
	if technical.UpdatedAt != technical.History[2].At || technical.SentAt != screened.SentAt {
		t.Errorf("updated at %d and sent at %d", technical.UpdatedAt, technical.SentAt)
	}
	maria.wantUnchanged(technical)

	if back := maria.move(technical, "enviada"); !slices.Equal(back.stages(), []string{"enviada", "triagem", "tecnica", "enviada"}) {
		t.Errorf("going back gave %v", back.stages())
	}
}

func TestSameStageChangesNothing(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	created := maria.create("Acme", "Dev", "Gupy")
	if same := maria.move(created, "enviada"); !reflect.DeepEqual(same, created) {
		t.Errorf("the application became %+v", same)
	}
	maria.wantUnchanged(created)
}

func TestStageChangeFromAStaleScreenIsRefused(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	created := maria.create("Acme", "Dev", "Gupy")
	current := maria.move(created, "triagem")
	for _, stage := range []string{"tecnica", "triagem"} {
		wantProblem(t, maria.moveResponse(created, stage), http.StatusConflict, "conflito")
	}
	maria.wantUnchanged(current)
}

func TestSimultaneousStageChangesKeepOne(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	created := maria.create("Acme", "Dev", "Gupy")
	statuses := make([]int, 10)
	var group sync.WaitGroup
	for i := range statuses {
		group.Go(func() { statuses[i] = maria.moveResponse(created, "triagem").StatusCode })
	}
	group.Wait()
	slices.Sort(statuses)
	if statuses[0] != http.StatusOK || statuses[1] != http.StatusConflict || statuses[9] != http.StatusConflict {
		t.Errorf("the answers were %v, want one 200 and the others 409", statuses)
	}
	if shown := maria.show(created.ID); !slices.Equal(shown.stages(), []string{"enviada", "triagem"}) {
		t.Errorf("the history is %v", shown.stages())
	}
}

func TestWrongStageFieldsAreNamed(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	created := maria.create("Acme", "Dev", "Gupy")
	for name, test := range map[string]struct {
		body   map[string]any
		fields []string
	}{
		"nothing sent":  {map[string]any{}, []string{"etapa", "atualizadaEm"}},
		"unknown stage": {map[string]any{"etapa": "contratada", "atualizadaEm": created.UpdatedAt}, []string{"etapa"}},
		"no version":    {map[string]any{"etapa": "triagem"}, []string{"atualizadaEm"}},
		"text version":  {map[string]any{"etapa": "triagem", "atualizadaEm": fmt.Sprint(created.UpdatedAt)}, []string{"atualizadaEm"}},
	} {
		t.Run(name, func(t *testing.T) {
			wantProblem(t, maria.patch(created.ID, "stage", test.body), http.StatusUnprocessableEntity, "validacao_falhou", test.fields...)
		})
	}
	wantProblem(t, maria.do(http.MethodPatch, path+"/"+created.ID+"/stage", "triagem"), http.StatusBadRequest, "dados_invalidos")
	maria.wantUnchanged(created)
}

func TestUndoRemovesOnlyTheLastChange(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	created := maria.create("Acme", "Dev", "Gupy")
	screened := maria.move(created, "triagem")
	technical := maria.move(screened, "tecnica")
	last := technical.History[2].At

	undone := want[application](t, maria.undo(created.ID, last), http.StatusOK)
	if undone.Stage != "triagem" || !slices.Equal(undone.History, screened.History) || undone.UpdatedAt <= technical.UpdatedAt {
		t.Errorf("undoing gave %+v", undone)
	}
	// The second half of a double click.
	wantProblem(t, maria.undo(created.ID, last), http.StatusNotFound, "nao_encontrado")
	maria.wantUnchanged(undone)

	if again := maria.move(undone, "final"); !slices.Equal(again.stages(), []string{"enviada", "triagem", "final"}) || again.History[2].At <= last {
		t.Errorf("moving after undoing gave %v", again.History)
	}
}

func TestUndoRefusesOtherChanges(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	created := maria.create("Acme", "Dev", "Gupy")
	wantProblem(t, maria.undo(created.ID, created.SentAt), http.StatusConflict, "conflito")

	screened := maria.move(created, "triagem")
	technical := maria.move(screened, "tecnica")
	wantProblem(t, maria.undo(created.ID, created.SentAt), http.StatusConflict, "conflito")
	wantProblem(t, maria.undo(created.ID, screened.History[1].At), http.StatusConflict, "conflito")
	wantProblem(t, maria.undo(created.ID, 1), http.StatusNotFound, "nao_encontrado")
	wantProblem(t, maria.do(http.MethodDelete, path+"/"+created.ID+"/stages/ultima", ""), http.StatusNotFound, "nao_encontrado")
	maria.wantUnchanged(technical)
}

func TestSimultaneousUndosRemoveOneChange(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	technical := maria.move(maria.move(maria.create("Acme", "Dev", "Gupy"), "triagem"), "tecnica")
	statuses := make([]int, 10)
	var group sync.WaitGroup
	for i := range statuses {
		group.Go(func() { statuses[i] = maria.undo(technical.ID, technical.UpdatedAt).StatusCode })
	}
	group.Wait()
	slices.Sort(statuses)
	if statuses[0] != http.StatusOK || statuses[1] != http.StatusNotFound || statuses[9] != http.StatusNotFound {
		t.Errorf("the answers were %v, want one 200 and the others 404", statuses)
	}
	if shown := maria.show(technical.ID); !slices.Equal(shown.stages(), []string{"enviada", "triagem"}) {
		t.Errorf("the history is %v", shown.stages())
	}
}
