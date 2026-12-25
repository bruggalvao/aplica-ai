package job_test

import (
	"fmt"
	"io"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

const applicationsPath = "/v1/applications"

type application struct {
	ID        string      `json:"id"`
	Company   string      `json:"empresa"`
	Role      string      `json:"cargo"`
	Source    string      `json:"plataforma"`
	Stage     string      `json:"etapa"`
	History   []stage     `json:"historico"`
	UpdatedAt int64       `json:"atualizadaEm"`
	Notes     string      `json:"notas"`
	Job       *appliedJob `json:"vaga"`
}

type stage struct {
	Name string `json:"etapa"`
	At   int64  `json:"em"`
}

type appliedJob struct {
	ID          *string `json:"id"`
	URL         string  `json:"url"`
	WorkMode    *string `json:"modalidade"`
	City        *string `json:"cidade"`
	Abroad      bool    `json:"exterior"`
	Level       *string `json:"nivel"`
	Salary      *string `json:"salario"`
	Rating      *int    `json:"nota"`
	Description *string `json:"descricao"`
}

type applicationPage struct {
	Items []application `json:"dados"`
	Total int           `json:"total"`
}

func (p *person) applications(query string) applicationPage {
	p.t.Helper()
	return want[applicationPage](p.t, p.do(http.MethodGet, applicationsPath+query, ""), http.StatusOK)
}

// applied opens the application that the person has for this job.
func (p *person) applied(jobID string) application {
	p.t.Helper()
	link := p.open(jobID).Application
	if link == nil {
		p.t.Fatal("the job has no application")
	}
	return p.application(link.ID)
}

func (p *person) application(id string) application {
	p.t.Helper()
	return want[application](p.t, p.do(http.MethodGet, applicationsPath+"/"+id, ""), http.StatusOK)
}

func (p *person) moveTo(a application, target string) application {
	p.t.Helper()
	body := toJSON(p.t, map[string]any{"etapa": target, "atualizadaEm": a.UpdatedAt})
	return want[application](p.t, p.do(http.MethodPatch, applicationsPath+"/"+a.ID+"/stage", body), http.StatusOK)
}

func (a *testAPI) wantRows(t *testing.T, applications, stages int) {
	t.Helper()
	var gotApplications, gotStages int
	err := a.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM application), (SELECT count(*) FROM application_stage)`).
		Scan(&gotApplications, &gotStages)
	if err != nil {
		t.Fatal(err)
	}
	if gotApplications != applications || gotStages != stages {
		t.Errorf("%d applications and %d stages, want %d and %d", gotApplications, gotStages, applications, stages)
	}
}

func pointer[T any](value T) *T { return &value }

func fullJob() job {
	return job{
		source: "Workable", title: "Líder de Dados", company: "Açaí Ltda", url: "https://exemplo.com/vagas/1?a=1&b=2",
		description: "<b>Tudo</b> sobre a vaga.\n", level: "senior", workMode: "hibrido", city: "São Paulo", abroad: true, salary: "R$ 12.000",
	}
}

// V10: the application keeps everything the job said, from any source.
func TestApplyingCopiesTheWholeJob(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.store(t, fullJob())
	api.deliver(t, "maria", id, newest)
	maria.mustRate(id, 8)
	before := time.Now().Add(-time.Second).UnixMilli()

	maria.mark(id, "PUT application")

	got := maria.applied(id)
	if got.Company != "Açaí Ltda" || got.Role != "Líder de Dados" || got.Source != "Workable" || got.Stage != "enviada" ||
		len(got.History) != 1 || got.History[0].Name != "enviada" || got.History[0].At < before {
		t.Errorf("got %+v", got)
	}
	expected := &appliedJob{
		ID: &id, URL: "https://exemplo.com/vagas/1?a=1&b=2", WorkMode: pointer("hibrido"), City: pointer("São Paulo"), Abroad: true,
		Level: pointer("senior"), Salary: pointer("R$ 12.000"), Rating: pointer(8), Description: pointer("<b>Tudo</b> sobre a vaga.\n"),
	}
	if !reflect.DeepEqual(got.Job, expected) {
		t.Errorf("copied %s, want %s", toJSON(t, got.Job), toJSON(t, expected))
	}

	// The description can be long, so only the opened application has it.
	expected.Description = nil
	listed := maria.applications("").Items
	if len(listed) != 1 || !reflect.DeepEqual(listed[0].Job, expected) {
		t.Errorf("listed %s, want %s", toJSON(t, listed), toJSON(t, expected))
	}
	if changed := maria.moveTo(got, "entrevista"); !reflect.DeepEqual(changed.Job, expected) {
		t.Errorf("a change answered %s, want %s", toJSON(t, changed.Job), toJSON(t, expected))
	}
	// Found the same way as the ones created by hand, without accents or case.
	if found := maria.applications("?busca=ACAI+ltda+lider").Total; found != 1 {
		t.Errorf("the search found %d", found)
	}
}

func TestApplyingToAJobThatSaysLittleKeepsItEmpty(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.deliverMany(t, "maria", 1)[0]
	maria.mark(id, "PUT application")
	expected := &appliedJob{ID: &id, URL: "https://exemplo.com/vaga", Description: pointer("")}
	if got := maria.applied(id).Job; !reflect.DeepEqual(got, expected) {
		t.Errorf("copied %s, want %s", toJSON(t, got), toJSON(t, expected))
	}
}

func TestApplicationCreatedByHandHasNoJob(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	response := maria.do(http.MethodPost, applicationsPath, `{"empresa": "Acme", "cargo": "Dev", "plataforma": "Gupy"}`, "Idempotency-Key", "k")
	created := want[application](t, response, http.StatusCreated)
	if created.Job != nil || maria.application(created.ID).Job != nil || maria.applications("").Items[0].Job != nil {
		t.Error("it came with a job")
	}
	// Any source is only for what comes from a job.
	response = maria.do(http.MethodPost, applicationsPath, `{"empresa": "Acme", "cargo": "Dev", "plataforma": "Workable"}`, "Idempotency-Key", "w")
	wantProblem(t, response, http.StatusUnprocessableEntity, "validacao_falhou", "plataforma")
}

// V10: the person still has to read what they applied to after the source changes it or takes it down.
func TestApplicationOutlivesChangesInTheJob(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.store(t, fullJob())
	api.deliver(t, "maria", id, newest)
	maria.mark(id, "PUT application")
	before := maria.applied(id)

	api.exec(t, `UPDATE job SET source = 'Outra', title = 'x', company = 'x', url = 'https://x.com', description = 'x', level = NULL,
		work_mode = NULL, city = NULL, abroad = false, salary = NULL`)
	if after := maria.application(before.ID); !reflect.DeepEqual(after, before) {
		t.Errorf("after the change: %s, want %s", toJSON(t, after), toJSON(t, before))
	}

	api.exec(t, `DELETE FROM job`)
	before.Job.ID = nil
	if after := maria.application(before.ID); !reflect.DeepEqual(after, before) {
		t.Errorf("after the removal: %s, want %s", toJSON(t, after), toJSON(t, before))
	}
	if moved := maria.moveTo(before, "entrevista"); moved.Stage != "entrevista" {
		t.Errorf("moved to %s", moved.Stage)
	}
}

func TestApplyingTwiceKeepsOneApplication(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.deliverMany(t, "maria", 1)[0]
	maria.mark(id, "PUT application")
	moved := maria.moveTo(maria.applied(id), "entrevista")

	maria.mark(id, "PUT application")

	moved.Job.Description = pointer("")
	if got := maria.applied(id); !reflect.DeepEqual(got, moved) {
		t.Errorf("the repetition changed it to %s, want %s", toJSON(t, got), toJSON(t, moved))
	}
	api.wantRows(t, 1, 2)
}

// together sends every change at the same moment, and returns the status of each answer.
func (p *person) together(id string, changes ...string) []int {
	statuses := make([]int, len(changes))
	start := make(chan struct{})
	var wait sync.WaitGroup
	for i, change := range changes {
		wait.Go(func() {
			method, mark, _ := strings.Cut(change, " ")
			<-start
			statuses[i] = p.send(method, jobsPath+"/"+id+"/"+mark, "").StatusCode
		})
	}
	close(start)
	wait.Wait()
	return statuses
}

func TestApplyingAtTheSameTimeCreatesOneApplication(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	for i, id := range api.deliverMany(t, "maria", 5) {
		for _, status := range maria.together(id, slices.Repeat([]string{"PUT application"}, 8)...) {
			if status != http.StatusNoContent {
				t.Errorf("answered %d, want 204", status)
			}
		}
		api.wantRows(t, i+1, i+1)
	}
}

// Two devices may disagree, but a job must never end both discarded and in the applications.
func TestDiscardingAndApplyingAtTheSameTimeNeverKeepsBoth(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	for _, id := range api.deliverMany(t, "maria", 20) {
		statuses := maria.together(id, "PUT discard", "PUT application", "PUT discard")
		if statuses[1] != http.StatusNoContent {
			t.Errorf("applying answered %d", statuses[1])
		}
		for _, status := range []int{statuses[0], statuses[2]} {
			if status != http.StatusNoContent && status != http.StatusConflict {
				t.Errorf("discarding answered %d", status)
			}
		}
		if got := maria.open(id); got.Discarded || got.Application == nil {
			t.Errorf("discarded %t, application %v", got.Discarded, got.Application)
		}
	}
	api.wantRows(t, 20, 20)
}

// V7: marking takes the job out of Vagas, and correcting brings it back as it was.
func TestAppliedJobLeavesEveryFilterAndComesBackTheSame(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	ids := api.deliverMany(t, "maria", 3)
	id := ids[1]
	maria.mark(id, "PUT favorite")
	maria.mustRate(id, 9)
	filters := []string{"novas", "todas", "favoritas", "com_nota"}
	before, opened := map[string]list{}, maria.open(id)
	for _, filter := range filters {
		before[filter] = maria.list("?filtro=" + filter)
	}

	maria.mark(id, "PUT application")
	for _, filter := range filters {
		got := maria.list("?filtro=" + filter)
		if slices.Contains(got.ids(), id) || got.Total != before[filter].Total-1 {
			t.Errorf("%s still counts the job: %+v", filter, got)
		}
	}
	got := maria.open(id)
	if got.Application == nil || got.Application.Stage != "enviada" {
		t.Errorf("the job opens with the application %+v", got.Application)
	}
	got.Application = nil
	if !reflect.DeepEqual(got, opened) {
		t.Errorf("the marks changed: %+v, want %+v", got, opened)
	}

	created := maria.applied(id).ID
	for range 2 {
		maria.mark(id, "DELETE application")
		if got := maria.open(id); !reflect.DeepEqual(got, opened) {
			t.Errorf("came back as %+v, want %+v", got, opened)
		}
		for _, filter := range filters {
			if got := maria.list("?filtro=" + filter); !reflect.DeepEqual(got, before[filter]) {
				t.Errorf("%s came back as %+v, want %+v", filter, got, before[filter])
			}
		}
	}
	api.wantRows(t, 0, 0)
	wantProblem(t, maria.do(http.MethodGet, applicationsPath+"/"+created, ""), http.StatusNotFound, "nao_encontrado")

	maria.mark(id, "PUT application")
	api.wantRows(t, 1, 1)
}

func TestCorrectingOneJobKeepsTheOtherApplications(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	ids := api.deliverMany(t, "maria", 2)
	maria.mark(ids[0], "PUT application")
	maria.mark(ids[1], "PUT application")
	byHand := maria.do(http.MethodPost, applicationsPath, `{"empresa": "Acme", "cargo": "Dev", "plataforma": "Gupy"}`, "Idempotency-Key", "k")
	manual := want[application](t, byHand, http.StatusCreated)

	maria.mark(ids[0], "DELETE application")

	left := []string{manual.ID, maria.applied(ids[1]).ID}
	if got := maria.applications(""); got.Total != 2 || got.Items[0].ID != left[0] || got.Items[1].ID != left[1] {
		t.Errorf("left %s, want %v", toJSON(t, got), left)
	}
}

// V7: the two groups of the Candidaturas screen.
func TestInterviewMovesTheApplicationToTheOtherGroup(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	ids := api.deliverMany(t, "maria", 3)
	for _, id := range ids {
		maria.mark(id, "PUT application")
	}
	wantGroups := func(sent, interviews int) {
		t.Helper()
		for stage, total := range map[string]int{"enviada": sent, "entrevista": interviews} {
			if got := maria.applications("?etapa=" + stage); got.Total != total || len(got.Items) != total {
				t.Errorf("%s has %d of %d, want %d", stage, len(got.Items), got.Total, total)
			}
		}
	}
	wantGroups(3, 0)

	moved := maria.moveTo(maria.applied(ids[0]), "entrevista")
	wantGroups(2, 1)
	if link := maria.open(ids[0]).Application; link.Stage != "entrevista" || link.ID != moved.ID {
		t.Errorf("the job says %+v", link)
	}

	last := moved.History[len(moved.History)-1].At
	undone := maria.do(http.MethodDelete, fmt.Sprintf("%s/%s/stages/%d", applicationsPath, moved.ID, last), "")
	if got := want[application](t, undone, http.StatusOK); got.Stage != "enviada" {
		t.Errorf("undone to %s", got.Stage)
	}
	wantGroups(3, 0)
}

// The latest word of the person wins over a discard from another device, but an application is not discarded by accident.
func TestDiscardAndApplicationExcludeEachOther(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.deliverMany(t, "maria", 1)[0]
	maria.mark(id, "PUT discard")
	maria.mark(id, "PUT application")
	if maria.open(id).Discarded {
		t.Error("the job is still discarded")
	}

	refused := maria.do(http.MethodPut, jobsPath+"/"+id+"/discard", "")
	body, err := io.ReadAll(refused.Body)
	if err != nil {
		t.Fatal(err)
	}
	if refused.StatusCode != http.StatusConflict || !strings.Contains(string(body), "Esta vaga já está em Candidaturas.") {
		t.Errorf("discarding answered %d %s", refused.StatusCode, body)
	}
	if got := maria.open(id); got.Discarded || got.Application == nil {
		t.Errorf("the refused discard left %+v", got)
	}

	maria.mark(id, "DELETE application")
	if maria.list("").Total != 1 {
		t.Error("the corrected job did not come back")
	}
	maria.mark(id, "PUT discard")
}

// V9: the same job, two people, and neither reaches the application of the other.
func TestEachPersonHasTheirOwnApplicationForTheSameJob(t *testing.T) {
	api := newAPI(t)
	maria, bia := api.join(t, "maria"), api.join(t, "bia")
	id := api.deliverMany(t, "maria", 1)[0]
	api.deliver(t, "bia", id, newest)
	maria.mustRate(id, 3)
	maria.mark(id, "PUT application")

	if got := bia.open(id); got.Application != nil {
		t.Errorf("bia sees the application of maria: %+v", got.Application)
	}
	if jobs, applications := bia.list("").Total, bia.applications("").Total; jobs != 1 || applications != 0 {
		t.Errorf("bia has %d jobs and %d applications, want 1 and 0", jobs, applications)
	}
	bia.mark(id, "PUT discard")
	bia.mark(id, "DELETE application")
	hers := maria.applied(id)

	bia.mark(id, "PUT application")
	other := bia.applied(id)
	if other.ID == hers.ID || other.Job.Rating != nil {
		t.Errorf("bia got %+v", other)
	}
	for _, route := range []struct{ method, end, body string }{
		{http.MethodGet, "", ""},
		{http.MethodPatch, "/stage", toJSON(t, map[string]any{"etapa": "entrevista", "atualizadaEm": hers.UpdatedAt})},
		{http.MethodDelete, fmt.Sprintf("/stages/%d", hers.History[0].At), ""},
	} {
		wantProblem(t, bia.do(route.method, applicationsPath+"/"+hers.ID+route.end, route.body), http.StatusNotFound, "nao_encontrado")
	}

	bia.mark(id, "DELETE application")
	if got := maria.applied(id); !reflect.DeepEqual(got, hers) {
		t.Errorf("bia changed the application of maria: %s, want %s", toJSON(t, got), toJSON(t, hers))
	}
}

func TestDeletingTheAccountErasesItsApplicationsToJobs(t *testing.T) {
	api := newAPI(t)
	maria, bia := api.join(t, "maria"), api.join(t, "bia")
	id := api.store(t, fullJob())
	for name, visitor := range map[string]*person{"maria": maria, "bia": bia} {
		api.deliver(t, name, id, newest)
		visitor.mark(id, "PUT application")
	}

	response := maria.do(http.MethodPost, "/v1/account/delete", toJSON(t, map[string]string{"senha": password}))
	if response.StatusCode != http.StatusNoContent {
		t.Fatalf("deleting the account answered %d", response.StatusCode)
	}

	api.wantRows(t, 1, 1)
	if bia.applied(id).Company != "Açaí Ltda" {
		t.Error("bia lost her application")
	}
}

// A code sent by hand must not take the place of the one that a job uses.
func TestCodeChosenByThePersonDoesNotBlockTheJob(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.deliverMany(t, "maria", 1)[0]
	response := maria.do(http.MethodPost, applicationsPath, `{"empresa": "Acme", "cargo": "Dev", "plataforma": "Gupy"}`, "Idempotency-Key", "vaga:"+id)
	want[application](t, response, http.StatusCreated)
	maria.mark(id, "PUT application")
	api.wantRows(t, 2, 2)
}
