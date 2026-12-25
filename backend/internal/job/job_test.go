package job_test

import (
	"encoding/json"
	"io"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestListShowsEachFilterFromTheNewestToTheOldest(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	ids := api.deliverMany(t, "maria", 5)
	maria.mark(ids[0], "PUT seen")
	maria.mark(ids[1], "PUT favorite")
	maria.mark(ids[3], "PUT favorite")
	maria.mustRate(ids[3], 7)
	maria.mustRate(ids[4], 1)
	maria.mark(ids[4], "PUT seen")

	for query, expected := range map[string][]string{
		"":                   ids,
		"?filtro=todas":      ids,
		"?filtro=novas":      {ids[1], ids[2], ids[3]},
		"?filtro=favoritas":  {ids[1], ids[3]},
		"?filtro=com_nota":   {ids[3], ids[4]},
		"?limite=5":          ids,
		"?filtro=&limite=50": nil,
	} {
		if expected == nil {
			wantProblem(t, maria.do(http.MethodGet, jobsPath+query, ""), http.StatusUnprocessableEntity, "validacao_falhou", "filtro")
			continue
		}
		got := maria.list(query)
		if !slices.Equal(got.ids(), expected) || got.Total != len(expected) || got.More {
			t.Errorf("%q: got %v (total %d, more %t), want %v", query, got.ids(), got.Total, got.More, expected)
		}
	}
}

func TestWhoReceivedNothingGetsAnEmptyList(t *testing.T) {
	got := newAPI(t).join(t, "maria").list("")
	if got.Items == nil || len(got.Items) != 0 || got.Total != 0 || got.More {
		t.Errorf("got %+v", got)
	}
}

func TestJobCarriesWhatTheSourceSaid(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.store(t, job{
		source: "Um Site Novo", title: "ML Engineer", company: "Acme", url: "HTTPS://exemplo.com/vagas/1?a=1&b=2",
		description: "Tudo sobre a vaga.", level: "senior", workMode: "hibrido", city: "São Paulo", abroad: true,
		salary: "R$ 12.000", publishedAt: newest.Add(-48 * time.Hour),
	})
	api.deliver(t, "maria", id, newest)

	text := func(value string) *string { return &value }
	expected := item{
		ID: id, Title: "ML Engineer", Company: "Acme", Source: "Um Site Novo", WorkMode: text("hibrido"), City: text("São Paulo"),
		Abroad: true, Level: text("senior"), URL: "HTTPS://exemplo.com/vagas/1?a=1&b=2", Unseen: true,
	}
	sameMoment := func(got string, at time.Time) bool {
		parsed, err := time.Parse(time.RFC3339, got)
		return err == nil && parsed.Equal(at)
	}
	listed := maria.list("").Items[0]
	if !sameMoment(listed.FoundAt, newest) {
		t.Errorf("found at %s", listed.FoundAt)
	}
	expected.FoundAt = listed.FoundAt
	if !reflect.DeepEqual(listed, expected) {
		t.Errorf("listed %+v, want %+v", listed, expected)
	}
	got := maria.open(id)
	if !reflect.DeepEqual(got.item, expected) {
		t.Errorf("opened %+v, want %+v", got.item, expected)
	}
	if got.Description != "Tudo sobre a vaga." || got.Salary == nil || *got.Salary != "R$ 12.000" || got.Discarded ||
		got.PublishedAt == nil || !sameMoment(*got.PublishedAt, newest.Add(-48*time.Hour)) {
		t.Errorf("opened %+v", got)
	}
}

func TestWhatTheSourceDidNotSayComesEmpty(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.deliverMany(t, "maria", 1)[0]
	got := maria.open(id)
	if got.WorkMode != nil || got.City != nil || got.Level != nil || got.Rating != nil || got.Salary != nil ||
		got.PublishedAt != nil || got.Description != "" || got.Abroad {
		t.Errorf("opened %+v", got)
	}
	if listed := maria.list("").Items[0]; !reflect.DeepEqual(listed, got.item) {
		t.Errorf("listed %+v, opened %+v", listed, got.item)
	}
}

// The description comes from outside: it goes out whole, as text inside JSON, and only when the job is opened.
func TestDescriptionComesWholeAndOnlyWhenOpened(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	description := `<script>alert("oi")</script>` + "\n\t" + strings.Repeat("ação ", 20_000)
	id := api.store(t, job{source: "Gupy", title: "Dev", company: "Acme", description: description})
	api.deliver(t, "maria", id, newest)

	response := maria.do(http.MethodGet, jobsPath+"/"+id, "")
	if kind := response.Header.Get("Content-Type"); kind != "application/json" {
		t.Errorf("came as %q", kind)
	}
	if got := want[opened](t, response, http.StatusOK).Description; got != description {
		t.Errorf("the description changed: %d bytes, want %d", len(got), len(description))
	}
	body, err := io.ReadAll(maria.do(http.MethodGet, jobsPath, "").Body)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(body), "descricao") || strings.Contains(string(body), "alert") {
		t.Error("the list carries the description")
	}
}

func TestReadingDoesNotTakeTheJobOutOfTheNewOnes(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.deliverMany(t, "maria", 1)[0]
	for range 2 {
		if !maria.open(id).Unseen || maria.list("?filtro=novas").Total != 1 {
			t.Fatal("reading marked the job")
		}
	}
	maria.mark(id, "PUT seen")
	if maria.open(id).Unseen || maria.list("?filtro=novas").Total != 0 {
		t.Error("the job is still new")
	}
}

func TestEveryMarkCanBeRepeatedAndUndone(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.deliverMany(t, "maria", 1)[0]
	untouched := maria.open(id)
	eight := 8
	for _, step := range []struct {
		change string
		apply  func(*opened)
	}{
		{"DELETE favorite", func(*opened) {}},
		{"DELETE discard", func(*opened) {}},
		{"DELETE rating", func(*opened) {}},
		{"PUT seen", func(o *opened) { o.Unseen = false }},
		{"PUT favorite", func(o *opened) { o.Favorite = true }},
		{"PUT rating", func(o *opened) { o.Rating = &eight }},
		{"PUT discard", func(o *opened) { o.Discarded = true }},
		{"DELETE discard", func(o *opened) { o.Discarded = false }},
		{"DELETE rating", func(o *opened) { o.Rating = nil }},
		{"DELETE favorite", func(o *opened) { o.Favorite = false }},
	} {
		step.apply(&untouched)
		for range 2 {
			if step.change == "PUT rating" {
				maria.mustRate(id, eight)
			} else {
				maria.mark(id, step.change)
			}
			if got := maria.open(id); !reflect.DeepEqual(got, untouched) {
				t.Errorf("after %s: got %+v, want %+v", step.change, got, untouched)
			}
		}
	}
	var rows int
	if err := api.pool.QueryRow(t.Context(), `SELECT count(*) FROM account_job`).Scan(&rows); err != nil || rows != 1 {
		t.Errorf("%d rows (%v), want 1", rows, err)
	}
}

func TestDiscardedJobLeavesEveryFilterAndComesBackTheSame(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	ids := api.deliverMany(t, "maria", 3)
	id := ids[1]
	maria.mark(id, "PUT favorite")
	maria.mustRate(id, 9)
	filters := []string{"novas", "todas", "favoritas", "com_nota"}
	before := map[string]list{}
	for _, filter := range filters {
		before[filter] = maria.list("?filtro=" + filter)
	}

	maria.mark(id, "PUT discard")
	for _, filter := range filters {
		got := maria.list("?filtro=" + filter)
		if slices.Contains(got.ids(), id) || got.Total != before[filter].Total-1 {
			t.Errorf("%s still counts the discarded job: %+v", filter, got)
		}
	}
	if got := maria.open(id); !got.Discarded || !got.Favorite || got.Rating == nil || *got.Rating != 9 {
		t.Errorf("the discarded job opens as %+v", got)
	}

	maria.mark(id, "DELETE discard")
	for _, filter := range filters {
		if got := maria.list("?filtro=" + filter); !reflect.DeepEqual(got, before[filter]) {
			t.Errorf("%s came back as %+v, want %+v", filter, got, before[filter])
		}
	}
}

func TestRatingChangesAndRefusesWhatIsNotFromOneToTen(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.deliverMany(t, "maria", 1)[0]
	for _, rating := range []int{1, 10, 6} {
		maria.mustRate(id, rating)
		if got := maria.open(id).Rating; got == nil || *got != rating {
			t.Errorf("rated %d, got %v", rating, got)
		}
	}
	for _, body := range []string{
		`{}`, `{"nota": null}`, `{"nota": 0}`, `{"nota": 11}`, `{"nota": -1}`, `{"nota": 7.5}`, `{"nota": "8"}`,
		`{"nota": true}`, `{"nota": [8]}`, `{"nota": 65544}`,
	} {
		wantProblem(t, maria.rate(id, body), http.StatusUnprocessableEntity, "validacao_falhou", "nota")
	}
	for _, body := range []string{``, `8`, `{"nota": 8`} {
		wantProblem(t, maria.rate(id, body), http.StatusBadRequest, "dados_invalidos")
	}
	wantProblem(t, maria.rate(id, `{"nota": 8, "x": "`+strings.Repeat("a", 128<<10)+`"}`), http.StatusRequestEntityTooLarge, "pedido_grande")
	if got := maria.open(id).Rating; got == nil || *got != 6 {
		t.Errorf("a refused rating changed the saved one to %v", got)
	}
}

func TestListRefusesWrongParametersNamingAllOfThem(t *testing.T) {
	api := newAPI(t)
	maria, bia := api.join(t, "maria"), api.join(t, "bia")
	mine := api.deliverMany(t, "maria", 1)[0]
	for query, fields := range map[string][]string{
		"?filtro=arquivadas":          {"filtro"},
		"?limite=0":                   {"limite"},
		"?limite=51":                  {"limite"},
		"?limite=dez":                 {"limite"},
		"?depois=":                    {"depois"},
		"?depois=1":                   {"depois"},
		"?depois=" + unknownID:        {"depois"},
		"?filtro=x&limite=x&depois=x": {"filtro", "limite", "depois"},
	} {
		wantProblem(t, maria.do(http.MethodGet, jobsPath+query, ""), http.StatusUnprocessableEntity, "validacao_falhou", fields...)
	}
	// The job of someone else is refused exactly as one that does not exist.
	wantProblem(t, bia.do(http.MethodGet, jobsPath+"?depois="+mine, ""), http.StatusUnprocessableEntity, "validacao_falhou", "depois")
	wantProblem(t, maria.do(http.MethodGet, jobsPath+"?filtro=%zz", ""), http.StatusBadRequest, "dados_invalidos")
}

// walk follows the list to its end, and calls between after each part.
func walk(t *testing.T, p *person, filter string, between func(part list)) (ids []string) {
	t.Helper()
	query := "?limite=3&filtro=" + filter
	for {
		part := p.list(query)
		ids = append(ids, part.ids()...)
		if !part.More {
			return ids
		}
		if len(part.Items) != 3 || len(ids) > 100 {
			t.Fatalf("a part with %d jobs says there are more, after %d", len(part.Items), len(ids))
		}
		between(part)
		query = "?limite=3&filtro=" + filter + "&depois=" + part.Items[2].ID
	}
}

func TestMarkingWhileWalkingTheListNeverSkipsNorRepeats(t *testing.T) {
	for name, between := range map[string]func(*person, list){
		"nothing marked": func(*person, list) {},
		"all seen": func(p *person, part list) {
			for _, id := range part.ids() {
				p.mark(id, "PUT seen")
			}
		},
		"all discarded": func(p *person, part list) {
			for _, id := range part.ids() {
				p.mark(id, "PUT discard")
			}
		},
		"last one seen and discarded": func(p *person, part list) {
			p.mark(part.Items[2].ID, "PUT seen")
			p.mark(part.Items[2].ID, "PUT discard")
		},
	} {
		for _, filter := range []string{"novas", "todas"} {
			t.Run(name+" in "+filter, func(t *testing.T) {
				api := newAPI(t)
				maria := api.join(t, "maria")
				// Nine is a multiple of the part, so the last part must be full and say there is nothing else.
				ids := api.deliverMany(t, "maria", 9)
				if got := walk(t, maria, filter, func(part list) { between(maria, part) }); !slices.Equal(got, ids) {
					t.Errorf("got %v, want %v", got, ids)
				}
			})
		}
	}
}

func TestJobsFoundAtTheSameMomentAreAllListedOnce(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	ids := make([]string, 10)
	for i := range ids {
		ids[i] = api.store(t, job{source: "Gupy", title: "Dev", company: "Acme"})
		// Microseconds are the precision of the database, and must survive the way back.
		api.deliver(t, "maria", ids[i], newest.Add(123456*time.Microsecond))
	}
	got := walk(t, maria, "todas", func(list) {})
	slices.Sort(ids)
	slices.Reverse(ids)
	if !slices.Equal(got, ids) {
		t.Errorf("got %v, want %v", got, ids)
	}
}

func TestJobThatArrivesInTheMiddleDoesNotMoveTheRest(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	ids := api.deliverMany(t, "maria", 7)
	got := walk(t, maria, "todas", func(list) {
		api.deliver(t, "maria", api.store(t, job{source: "Gupy", title: "Nova", company: "Acme"}), time.Now())
	})
	if !slices.Equal(got, ids) {
		t.Errorf("got %v, want %v", got, ids)
	}
}

func TestTotalCountsTheWholeFilterInEveryPart(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	ids := api.deliverMany(t, "maria", 25)
	first := maria.list("")
	if len(first.Items) != 20 || first.Total != 25 || !first.More {
		t.Errorf("first part has %d of %d, more %t", len(first.Items), first.Total, first.More)
	}
	rest := maria.list("?depois=" + ids[19])
	if !slices.Equal(rest.ids(), ids[20:]) || rest.Total != 25 || rest.More {
		t.Errorf("the rest is %v of %d, more %t", rest.ids(), rest.Total, rest.More)
	}
	if past := maria.list("?depois=" + ids[24]); len(past.Items) != 0 || past.Total != 25 || past.More {
		t.Errorf("after the end came %+v", past)
	}
}

const unknownID = "00000000-0000-7000-8000-000000000000"

// everyRoute lists each request about one job, with a body that would work.
var everyRoute = []struct{ method, mark, body string }{
	{http.MethodGet, "", ""},
	{http.MethodPut, "/seen", ""},
	{http.MethodPut, "/favorite", ""},
	{http.MethodDelete, "/favorite", ""},
	{http.MethodPut, "/discard", ""},
	{http.MethodDelete, "/discard", ""},
	{http.MethodPut, "/rating", `{"nota": 8}`},
	{http.MethodDelete, "/rating", ""},
	{http.MethodPut, "/application", ""},
	{http.MethodDelete, "/application", ""},
}

// marks writes down every mark in the database, with whose it is.
func (a *testAPI) marks(t *testing.T) string {
	t.Helper()
	var all string
	err := a.pool.QueryRow(t.Context(), `SELECT string_agg(account_job::text, ';' ORDER BY account_id, job_id) FROM account_job`).Scan(&all)
	if err != nil {
		t.Fatal(err)
	}
	return all
}

func TestJobThatDidNotReachThePersonAnswersLikeOneThatDoesNotExist(t *testing.T) {
	api := newAPI(t)
	maria, bia := api.join(t, "maria"), api.join(t, "bia")
	owner := api.join(t, "dona")
	api.exec(t, `UPDATE account SET owner = true WHERE email = 'dona@exemplo.com'`)
	onlyMaria := api.deliverMany(t, "maria", 1)[0]
	nobody := api.store(t, job{source: "Gupy", title: "Dev", company: "Acme"})
	maria.mark(onlyMaria, "PUT favorite")
	maria.mustRate(onlyMaria, 3)
	before := api.marks(t)

	for _, route := range everyRoute {
		var first string
		for name, id := range map[string]string{
			"of someone else": onlyMaria, "of nobody": nobody, "unknown": unknownID,
			"malformed": "1", "not text": "%00", "sql": "'%20OR%201=1--",
		} {
			for who, visitor := range map[string]*person{"guest": bia, "owner": owner} {
				response := visitor.do(route.method, jobsPath+"/"+id+route.mark, route.body)
				body, err := io.ReadAll(response.Body)
				if err != nil {
					t.Fatal(err)
				}
				if first == "" {
					first = string(body)
				}
				if response.StatusCode != http.StatusNotFound || string(body) != first || !strings.Contains(first, "Esta vaga não existe.") {
					t.Errorf("%s: %s%s on a job %s = %d %s, want 404 %s", who, route.method, route.mark, name, response.StatusCode, body, first)
				}
			}
		}
	}
	if after := api.marks(t); after != before {
		t.Errorf("the marks changed:\n%s\nwant:\n%s", after, before)
	}
	for who, visitor := range map[string]*person{"guest": bia, "owner": owner} {
		if got := visitor.list(""); got.Total != 0 || len(got.Items) != 0 {
			t.Errorf("the %s sees %+v", who, got)
		}
	}
}

func TestTheSameJobHasTheMarksOfEachPerson(t *testing.T) {
	api := newAPI(t)
	maria, bia := api.join(t, "maria"), api.join(t, "bia")
	id := api.deliverMany(t, "maria", 1)[0]
	api.deliver(t, "bia", id, newest)
	clean := bia.open(id)

	maria.mark(id, "PUT seen")
	maria.mark(id, "PUT favorite")
	maria.mustRate(id, 2)
	maria.mark(id, "PUT discard")
	if got := bia.open(id); !reflect.DeepEqual(got, clean) {
		t.Errorf("bia sees the marks of maria: %+v", got)
	}
	for filter, total := range map[string]int{"todas": 1, "novas": 1, "favoritas": 0, "com_nota": 0} {
		if got := bia.list("?filtro=" + filter); got.Total != total || len(got.Items) != total {
			t.Errorf("bia has %d in %s, want %d", got.Total, filter, total)
		}
	}

	hers := maria.open(id)
	bia.mustRate(id, 10)
	bia.mark(id, "DELETE favorite")
	bia.mark(id, "DELETE discard")
	bia.mark(id, "DELETE rating")
	if got := maria.open(id); !reflect.DeepEqual(got, hers) {
		t.Errorf("bia changed the marks of maria: %+v, want %+v", got, hers)
	}
}

func TestEveryRouteAsksForASessionAndRefusesOtherSites(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.deliverMany(t, "maria", 1)[0]
	before := api.marks(t)
	visitor := &person{t: t, api: api}
	wantProblem(t, visitor.do(http.MethodGet, jobsPath, ""), http.StatusUnauthorized, "sem_sessao")
	for _, route := range everyRoute {
		target := jobsPath + "/" + id + route.mark
		wantProblem(t, visitor.do(route.method, target, route.body), http.StatusUnauthorized, "sem_sessao")
		if route.method != http.MethodGet {
			response := maria.do(route.method, target, route.body, "Origin", "https://outro.exemplo.com", "Sec-Fetch-Site", "cross-site")
			if response.StatusCode != http.StatusForbidden {
				t.Errorf("%s%s from another site = %d, want 403", route.method, route.mark, response.StatusCode)
			}
		}
	}
	if after := api.marks(t); after != before {
		t.Error("a refused request changed a mark")
	}
}

func TestAnswersAreNotKeptByTheBrowserAndLogsHaveNoJob(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	id := api.deliverMany(t, "maria", 1)[0]
	for _, target := range []string{jobsPath, jobsPath + "/" + id} {
		if kept := maria.do(http.MethodGet, target, "").Header.Get("Cache-Control"); kept != "no-store" {
			t.Errorf("%s has Cache-Control %q", target, kept)
		}
	}
	maria.list("?depois=" + id)
	if strings.Contains(api.logs.String(), id) {
		t.Error("the log has the id of the job")
	}
}

func TestNoRouteCreatesAJob(t *testing.T) {
	api := newAPI(t)
	maria := api.join(t, "maria")
	raw, err := json.Marshal(map[string]string{"cargo": "Dev", "empresa": "Acme", "fonte": "Gupy", "url": "https://exemplo.com"})
	if err != nil {
		t.Fatal(err)
	}
	for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete} {
		for _, target := range []string{jobsPath, jobsPath + "/" + unknownID} {
			if status := maria.send(method, target, string(raw)).StatusCode; status != http.StatusMethodNotAllowed && status != http.StatusNotFound {
				t.Errorf("%s %s = %d", method, target, status)
			}
		}
	}
	var jobs int
	if err := api.pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM job) + (SELECT count(*) FROM account_job)`).Scan(&jobs); err != nil || jobs != 0 {
		t.Errorf("%d rows were created (%v)", jobs, err)
	}
}
