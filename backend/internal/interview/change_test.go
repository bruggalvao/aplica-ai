package interview_test

import (
	"net/http"
	"reflect"
	"slices"
	"sync"
	"testing"
	"time"
)

// moved is a valid request to reschedule an interview the person is looking at.
func moved(seen interview, startsAt int64, minutes int) map[string]any {
	return map[string]any{"titulo": "Entrevista técnica", "inicio": startsAt, "minutos": minutes, "fuso": "UTC", "atualizadaEm": seen.UpdatedAt}
}

func (p *person) reschedule(id string, body map[string]any) *http.Response {
	p.t.Helper()
	return p.do(http.MethodPatch, path+"/"+id, toJSON(p.t, body))
}

func (p *person) cancel(id string, body map[string]any) *http.Response {
	p.t.Helper()
	return p.do(http.MethodPatch, path+"/"+id+"/cancel", toJSON(p.t, body))
}

func cancelling(seen interview, cancelled bool) map[string]any {
	return map[string]any{"cancelada": cancelled, "atualizadaEm": seen.UpdatedAt}
}

func (p *person) wantUnchanged(before interview) {
	p.t.Helper()
	if now := p.show(before.ID); now != before {
		p.t.Errorf("the interview became %+v, want %+v", now, before)
	}
}

func TestRescheduleMovesTheInterview(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	acme := maria.apply("Acme")
	before := maria.schedule(acme.ID, at(2026, time.December, 20, 15, 0), 45)

	after := want[interview](t, maria.reschedule(before.ID, moved(before, at(2026, time.December, 22, 10, 0), 90)), http.StatusOK)
	expected := interview{
		ID: before.ID, ApplicationID: acme.ID, Title: "Entrevista técnica", StartsAt: at(2026, time.December, 22, 10, 0),
		Minutes: 90, TimeZone: "UTC", UpdatedAt: after.UpdatedAt,
	}
	if after != expected || after.UpdatedAt <= before.UpdatedAt {
		t.Errorf("rescheduled to %+v, want %+v with a later atualizadaEm than %d", after, expected, before.UpdatedAt)
	}
	if shown := maria.show(before.ID); shown != after {
		t.Errorf("shows %+v, want %+v", shown, after)
	}
	maria.wantInPeriod(period(day(20)))
	maria.wantInPeriod(period(day(22)), after)
	if listed := maria.ofApplication(acme.ID); !reflect.DeepEqual(listed, []interview{after}) {
		t.Errorf("the application lists %+v, want %+v", listed, after)
	}
}

func TestRescheduleToTheSameValuesChangesNothing(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	before := maria.schedule(maria.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45)
	same := map[string]any{"titulo": before.Title, "inicio": before.StartsAt, "minutos": before.Minutes, "fuso": before.TimeZone, "atualizadaEm": before.UpdatedAt}

	if after := want[interview](t, maria.reschedule(before.ID, same), http.StatusOK); after != before {
		t.Errorf("returned %+v, want %+v", after, before)
	}
	maria.wantUnchanged(before)
}

func TestRescheduleKeepsTheApplication(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	acme, globex := maria.apply("Acme"), maria.apply("Globex")
	before := maria.schedule(acme.ID, at(2026, time.December, 20, 15, 0), 45)
	body := moved(before, at(2026, time.December, 21, 15, 0), 45)
	body["candidaturaId"] = globex.ID

	if after := want[interview](t, maria.reschedule(before.ID, body), http.StatusOK); after.ApplicationID != acme.ID {
		t.Errorf("moved to application %s, want it to stay in %s", after.ApplicationID, acme.ID)
	}
	if listed := maria.ofApplication(globex.ID); len(listed) != 0 {
		t.Errorf("the other application lists %+v, want nothing", listed)
	}
}

func TestWrongReschedulesAreNamedAndChangeNothing(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	before := maria.schedule(maria.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45)
	good := moved(before, at(2026, time.December, 21, 15, 0), 45)

	cases := map[string]struct {
		change map[string]any
		named  []string
	}{
		"empty title":       {map[string]any{"titulo": "  "}, []string{"titulo"}},
		"start in 1999":     {map[string]any{"inicio": at(1999, time.June, 1, 10, 0)}, []string{"inicio"}},
		"start as text":     {map[string]any{"inicio": "amanhã"}, []string{"inicio"}},
		"four minutes":      {map[string]any{"minutos": 4}, []string{"minutos"}},
		"481 minutes":       {map[string]any{"minutos": 481}, []string{"minutos"}},
		"server's zone":     {map[string]any{"fuso": "Local"}, []string{"fuso"}},
		"unknown zone":      {map[string]any{"fuso": "Mars/Base"}, []string{"fuso"}},
		"no version":        {map[string]any{"atualizadaEm": nil}, []string{"atualizadaEm"}},
		"version as text":   {map[string]any{"atualizadaEm": "ontem"}, []string{"atualizadaEm"}},
		"several are wrong": {map[string]any{"titulo": nil, "minutos": 0, "atualizadaEm": nil}, []string{"titulo", "minutos", "atualizadaEm"}},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			body := map[string]any{}
			for field, value := range good {
				body[field] = value
			}
			for field, value := range c.change {
				if value == nil {
					delete(body, field)
				} else {
					body[field] = value
				}
			}
			wantProblem(t, maria.reschedule(before.ID, body), http.StatusUnprocessableEntity, "validacao_falhou", c.named...)
			maria.wantUnchanged(before)
		})
	}
	wantProblem(t, maria.do(http.MethodPatch, path+"/"+before.ID, "{"), http.StatusBadRequest, "dados_invalidos")
	maria.wantUnchanged(before)
}

func TestWrongCancelsAreNamedAndChangeNothing(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	before := maria.schedule(maria.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45)

	wantProblem(t, maria.cancel(before.ID, map[string]any{"atualizadaEm": before.UpdatedAt}), http.StatusUnprocessableEntity, "validacao_falhou", "cancelada")
	wantProblem(t, maria.cancel(before.ID, map[string]any{"cancelada": "sim", "atualizadaEm": before.UpdatedAt}), http.StatusUnprocessableEntity, "validacao_falhou", "cancelada")
	wantProblem(t, maria.cancel(before.ID, map[string]any{"cancelada": true}), http.StatusUnprocessableEntity, "validacao_falhou", "atualizadaEm")
	wantProblem(t, maria.do(http.MethodPatch, path+"/"+before.ID+"/cancel", "[]"), http.StatusBadRequest, "dados_invalidos")
	maria.wantUnchanged(before)
}

func TestAStaleVersionChangesNothing(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	old := maria.schedule(maria.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45)
	current := want[interview](t, maria.reschedule(old.ID, moved(old, at(2026, time.December, 21, 15, 0), 45)), http.StatusOK)

	wantProblem(t, maria.reschedule(old.ID, moved(old, at(2026, time.December, 22, 15, 0), 45)), http.StatusConflict, "conflito")
	wantProblem(t, maria.cancel(old.ID, cancelling(old, true)), http.StatusConflict, "conflito")
	// Even a request that would change nothing is refused, so the screen learns it is stale.
	wantProblem(t, maria.cancel(old.ID, cancelling(old, false)), http.StatusConflict, "conflito")
	maria.wantUnchanged(current)
}

func TestSimultaneousReschedulesChangeOnce(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	before := maria.schedule(maria.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45)
	body := moved(before, at(2026, time.December, 21, 15, 0), 60)
	statuses := make([]int, 10)
	var group sync.WaitGroup
	for i := range statuses {
		group.Go(func() { statuses[i] = maria.reschedule(before.ID, body).StatusCode })
	}
	group.Wait()
	slices.Sort(statuses)
	if statuses[0] != http.StatusOK || statuses[1] != http.StatusConflict || statuses[9] != http.StatusConflict {
		t.Errorf("the answers were %v, want one 200 and the others 409", statuses)
	}
	if after := maria.show(before.ID); after.Minutes != 60 || after.UpdatedAt <= before.UpdatedAt {
		t.Errorf("the interview is %+v, want it rescheduled once", after)
	}
}

func TestCancelledInterviewLeavesThePeriodAndComesBack(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	acme := maria.apply("Acme")
	before := maria.schedule(acme.ID, at(2026, time.December, 20, 15, 0), 45)

	cancelled := want[interview](t, maria.cancel(before.ID, cancelling(before, true)), http.StatusOK)
	if !cancelled.Cancelled || cancelled.UpdatedAt <= before.UpdatedAt {
		t.Errorf("cancelling returned %+v, want it cancelled with a later atualizadaEm", cancelled)
	}
	maria.wantInPeriod(period(day(20)))
	maria.wantInPeriod(period(day(20))+"&incluirCanceladas=true", cancelled)
	if shown := maria.show(before.ID); shown != cancelled {
		t.Errorf("shows %+v, want %+v", shown, cancelled)
	}
	if listed := maria.ofApplication(acme.ID); !reflect.DeepEqual(listed, []interview{cancelled}) {
		t.Errorf("the application lists %+v, want %+v", listed, cancelled)
	}

	if again := want[interview](t, maria.cancel(before.ID, cancelling(cancelled, true)), http.StatusOK); again != cancelled {
		t.Errorf("cancelling twice returned %+v, want %+v", again, cancelled)
	}

	back := want[interview](t, maria.cancel(before.ID, cancelling(cancelled, false)), http.StatusOK)
	expected := before
	expected.UpdatedAt = back.UpdatedAt
	if back != expected || back.UpdatedAt <= cancelled.UpdatedAt {
		t.Errorf("undoing returned %+v, want %+v with a later atualizadaEm", back, expected)
	}
	maria.wantInPeriod(period(day(20)), back)
}

func TestCancelledInterviewIsNotRescheduled(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	before := maria.schedule(maria.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45)
	cancelled := want[interview](t, maria.cancel(before.ID, cancelling(before, true)), http.StatusOK)

	wantProblem(t, maria.reschedule(before.ID, moved(cancelled, at(2026, time.December, 21, 15, 0), 45)), http.StatusConflict, "conflito")
	maria.wantUnchanged(cancelled)
}

func TestChangingInterviewsLeavesTheApplicationAsItWas(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	acme := maria.apply("Acme")
	before := maria.schedule(acme.ID, at(2026, time.December, 20, 15, 0), 45)
	after := want[interview](t, maria.reschedule(before.ID, moved(before, at(2026, time.December, 21, 15, 0), 45)), http.StatusOK)
	want[interview](t, maria.cancel(before.ID, cancelling(after, true)), http.StatusOK)

	if now := maria.showApplication(acme.ID); !reflect.DeepEqual(now, acme) {
		t.Errorf("the application became %+v, want %+v", now, acme)
	}
}

func TestOnlyTheOwnerChangesAnInterview(t *testing.T) {
	api := newAPI(t)
	maria, joao := api.login(t, "maria"), api.login(t, "joao")
	hers := maria.schedule(maria.apply("Acme").ID, at(2026, time.December, 20, 15, 0), 45)

	for _, id := range []string{hers.ID, "0190a0a0-0000-7000-8000-000000000000", "nao-e-um-id"} {
		wantProblem(t, joao.reschedule(id, moved(hers, at(2026, time.December, 21, 15, 0), 45)), http.StatusNotFound, "nao_encontrado")
		wantProblem(t, joao.cancel(id, cancelling(hers, true)), http.StatusNotFound, "nao_encontrado")
	}
	maria.wantUnchanged(hers)
}
