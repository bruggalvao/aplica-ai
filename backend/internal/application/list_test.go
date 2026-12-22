package application_test

import (
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
)

func companies(listed page) []string {
	names := make([]string, len(listed.Items))
	for i, item := range listed.Items {
		names[i] = item.Company
	}
	return names
}

func (p *person) wantListed(query string, names ...string) {
	p.t.Helper()
	listed := p.list(query)
	if !slices.Equal(companies(listed), names) || listed.Total != len(names) || listed.Count != len(names) {
		p.t.Errorf("%q listed %v (total %d, count %d), want %v", query, companies(listed), listed.Total, listed.Count, names)
	}
}

func (a *testAPI) exec(t *testing.T, statement string, args ...any) {
	t.Helper()
	if _, err := a.pool.Exec(t.Context(), statement, args...); err != nil {
		t.Fatal(err)
	}
}

func TestFiltersAddUp(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	saoPaulo := maria.create("São Paulo Tech", "Dev Backend", "Gupy")
	maria.create("Acme 100%_", "Analista de Dados", "Lever")
	maria.create("Globex", "Dev Frontend", "Gupy")
	api.login(t, "joao").create("São Paulo Tech", "Dev Backend", "Gupy")
	api.exec(t, "INSERT INTO application_stage VALUES ($1, 2, 'triagem', now())", saoPaulo.ID)

	for query, names := range map[string][]string{
		"":                           {"Globex", "Acme 100%_", "São Paulo Tech"},
		"?busca=":                    {"Globex", "Acme 100%_", "São Paulo Tech"},
		"?busca=sao":                 {"São Paulo Tech"},
		"?busca=+S%C3%83O+":          {"São Paulo Tech"},
		"?busca=sa%CC%83o":           {"São Paulo Tech"},
		"?busca=dev":                 {"Globex", "São Paulo Tech"},
		"?busca=tech+dev":            {"São Paulo Tech"},
		"?busca=%25":                 {"Acme 100%_"},
		"?busca=_":                   {"Acme 100%_"},
		"?busca=nada":                {},
		"?etapa=triagem":             {"São Paulo Tech"},
		"?etapa=enviada":             {"Globex", "Acme 100%_"},
		"?plataforma=Gupy":           {"Globex", "São Paulo Tech"},
		"?plataforma=Ashby":          {},
		"?plataforma=Gupy&busca=dev": {"Globex", "São Paulo Tech"},
		"?plataforma=Gupy&busca=dev&etapa=enviada":  {"Globex"},
		"?plataforma=Lever&busca=dev&etapa=enviada": {},
	} {
		maria.wantListed(query, names...)
	}
}

func TestNewestComesFirstAndArchivedStayOut(t *testing.T) {
	api := newAPI(t)
	maria := api.login(t, "maria")
	first, second := maria.create("First", "Dev", "Gupy"), maria.create("Second", "Dev", "Gupy")
	maria.create("Newest", "Dev", "Gupy")
	api.exec(t, "UPDATE application SET sent_at = now() - interval '1 day' WHERE id = ANY($1::uuid[])", []string{first.ID, second.ID})

	tied := []string{"First", "Second"}
	if second.ID > first.ID {
		slices.Reverse(tied)
	}
	maria.wantListed("", append([]string{"Newest"}, tied...)...)

	api.exec(t, "UPDATE application SET archived = true WHERE company = 'Newest'")
	maria.wantListed("", tied...)
	maria.wantListed("?incluirArquivadas=false", tied...)
	maria.wantListed("?incluirArquivadas=true", append([]string{"Newest"}, tied...)...)
}

func TestPages(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	type summary struct{ number, limit, count, total, pages int }
	check := func(query string, want summary) page {
		t.Helper()
		listed := maria.list(query)
		got := summary{listed.Number, listed.Limit, listed.Count, listed.Total, listed.TotalPages}
		if got != want || len(listed.Items) != want.count {
			t.Errorf("%q = %+v with %d items, want %+v", query, got, len(listed.Items), want)
		}
		return listed
	}
	check("", summary{1, 20, 0, 0, 0})

	for i := range 21 {
		maria.create("Company "+strconv.Itoa(i), "Dev", "Gupy")
	}
	seen := map[string]bool{}
	for _, listed := range []page{
		check("", summary{1, 20, 20, 21, 2}),
		check("?pagina=2", summary{2, 20, 1, 21, 2}),
	} {
		for _, item := range listed.Items {
			seen[item.ID] = true
		}
	}
	if len(seen) != 21 {
		t.Errorf("the pages showed %d different applications, want 21", len(seen))
	}
	check("?pagina=3", summary{3, 20, 0, 21, 2})
	check("?pagina=1000000&limite=100", summary{1000000, 100, 0, 21, 1})
	check("?limite=7&pagina=3", summary{3, 7, 7, 21, 3})
	check("?limite=100", summary{1, 100, 21, 21, 1})
	check("?busca=company+20", summary{1, 20, 1, 1, 1})
}

func TestUnknownFilterValuesAreRefused(t *testing.T) {
	maria := newAPI(t).login(t, "maria")
	for query, fields := range map[string][]string{
		"pagina=0":                           {"pagina"},
		"pagina=-1":                          {"pagina"},
		"pagina=1.5":                         {"pagina"},
		"pagina=":                            {"pagina"},
		"pagina=1000001":                     {"pagina"},
		"pagina=99999999999999999999":        {"pagina"},
		"limite=0":                           {"limite"},
		"limite=101":                         {"limite"},
		"limite=dez":                         {"limite"},
		"etapa=contratada":                   {"etapa"},
		"etapa=":                             {"etapa"},
		"plataforma=gupy":                    {"plataforma"},
		"incluirArquivadas=sim":              {"incluirArquivadas"},
		"busca=" + strings.Repeat("a", 201):  {"busca"},
		"busca=a%00b":                        {"busca"},
		"busca=%ff":                          {"busca"},
		"limite=0&pagina=0&etapa=contratada": {"etapa", "pagina", "limite"},
		"busca=%zz":                          nil,
	} {
		t.Run(query, func(t *testing.T) {
			wantProblem(t, maria.do(http.MethodGet, path+"?"+query, ""), http.StatusBadRequest, "dados_invalidos", fields...)
		})
	}
	maria.wantListed("?busca=" + url.QueryEscape(strings.Repeat("ã", 200)))
}
