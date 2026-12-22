package application_test

import (
	"net/http"
	"reflect"
	"strings"
	"testing"
)

func (p *person) writeNotes(seen application, notes string) *http.Response {
	p.t.Helper()
	return p.patch(seen.ID, "notes", map[string]any{"notas": notes, "atualizadaEm": seen.UpdatedAt})
}

func (p *person) archive(id string, archived bool) application {
	p.t.Helper()
	return want[application](p.t, p.patch(id, "archive", map[string]any{"arquivada": archived}), http.StatusOK)
}

func TestNotesAreReplaced(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	current := maria.move(maria.create("Acme", "Dev", "Gupy"), "triagem")
	for _, notes := range []string{"Falar com a Ana.\r\n\tSegunda, às 10h 🙂", strings.Repeat("ã", 10_000), strings.Repeat("🙂", 10_000), ""} {
		expected := current
		expected.Notes = notes
		written := want[application](t, maria.writeNotes(current, notes), http.StatusOK)
		if written.UpdatedAt <= current.UpdatedAt {
			t.Errorf("updated at %d after %d", written.UpdatedAt, current.UpdatedAt)
		}
		expected.UpdatedAt = written.UpdatedAt
		if !reflect.DeepEqual(written, expected) {
			t.Errorf("writing %.20q gave another application: %.300v", notes, written)
		}
		maria.wantUnchanged(written)
		current = written
	}
}

func TestNotesFromAStaleScreenAreRefused(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	seen := maria.create("Acme", "Dev", "Gupy")
	phone := want[application](t, maria.writeNotes(seen, "Do celular"), http.StatusOK)
	wantProblem(t, maria.writeNotes(seen, "Do computador"), http.StatusConflict, "conflito")
	maria.wantUnchanged(phone)
}

func TestWrongNotesAreNamed(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	created := maria.create("Acme", "Dev", "Gupy")
	for name, test := range map[string]struct {
		body   map[string]any
		fields []string
	}{
		"nothing sent":   {map[string]any{}, []string{"notas", "atualizadaEm"}},
		"too long":       {map[string]any{"notas": strings.Repeat("ã", 10_001), "atualizadaEm": created.UpdatedAt}, []string{"notas"}},
		"zero character": {map[string]any{"notas": "a\x00b", "atualizadaEm": created.UpdatedAt}, []string{"notas"}},
		"null":           {map[string]any{"notas": nil, "atualizadaEm": created.UpdatedAt}, []string{"notas"}},
		"no version":     {map[string]any{"notas": "Oi"}, []string{"atualizadaEm"}},
	} {
		t.Run(name, func(t *testing.T) {
			wantProblem(t, maria.patch(created.ID, "notes", test.body), http.StatusUnprocessableEntity, "validacao_falhou", test.fields...)
		})
	}
	maria.wantUnchanged(created)
}

func TestArchivingOnlyHidesFromTheList(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	noted := want[application](t, maria.writeNotes(maria.move(maria.create("Acme", "Dev", "Gupy"), "triagem"), "Oi"), http.StatusOK)

	archived := maria.archive(noted.ID, true)
	expected := noted
	expected.Archived, expected.UpdatedAt = true, archived.UpdatedAt
	if !reflect.DeepEqual(archived, expected) || archived.UpdatedAt <= noted.UpdatedAt {
		t.Errorf("archiving gave %+v, want %+v", archived, expected)
	}
	maria.wantListed("")
	maria.wantListed("?incluirArquivadas=true", "Acme")
	maria.wantUnchanged(archived)
	if again := maria.archive(noted.ID, true); !reflect.DeepEqual(again, archived) {
		t.Errorf("archiving again gave %+v", again)
	}

	back := maria.archive(noted.ID, false)
	expected.Archived, expected.UpdatedAt = false, back.UpdatedAt
	if !reflect.DeepEqual(back, expected) || back.UpdatedAt <= archived.UpdatedAt {
		t.Errorf("bringing it back gave %+v, want %+v", back, expected)
	}
	maria.wantListed("", "Acme")
}

func TestArchivingNeedsTrueOrFalse(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	created := maria.create("Acme", "Dev", "Gupy")
	for _, body := range []map[string]any{{}, {"arquivada": nil}, {"arquivada": "true"}, {"arquivada": 1}} {
		wantProblem(t, maria.patch(created.ID, "archive", body), http.StatusUnprocessableEntity, "validacao_falhou", "arquivada")
	}
	maria.wantUnchanged(created)
}
