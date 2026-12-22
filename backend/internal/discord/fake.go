package discord

import (
	"context"
	"html/template"
	"net/http"
	"net/url"
	"strings"
)

const (
	fakePath       = "/v1/dev/discord"
	fakeCodePrefix = "falso:"
)

type persona struct {
	person Person
	note   string
	err    error
}

var personas = []persona{
	{Person{ID: "1", Username: "maria", DisplayName: "Maria Silva"}, "membro", nil},
	{Person{ID: "2", Username: "joao", DisplayName: "João Souza"}, "membro", nil},
	{Person{ID: "3", Username: "visitante", DisplayName: "Visitante"}, "fora da comunidade", ErrNotMember},
	{Person{ID: "4", Username: "novata", DisplayName: "Novata"}, "ainda não aceitou as regras", ErrRulesPending},
}

// Fake stands in for Discord on a developer's machine: a local page asks who to log in as.
// Anyone who reaches it gets in, so the configuration only allows it on local addresses.
type Fake struct {
	publicURL   *url.URL
	callbackURL *url.URL
}

func NewFake(publicURL, callbackURL *url.URL) *Fake {
	return &Fake{publicURL, callbackURL}
}

func (f *Fake) AuthorizeURL(state string) string {
	page := f.publicURL.JoinPath(fakePath)
	page.RawQuery = url.Values{"state": {state}}.Encode()
	return page.String()
}

func (f *Fake) Identify(_ context.Context, code string) (Person, error) {
	username, ok := strings.CutPrefix(code, fakeCodePrefix)
	for _, p := range personas {
		if ok && p.person.Username == username {
			return p.person, p.err
		}
	}
	return Person{}, ErrCodeRefused
}

var fakePage = template.Must(template.New("").Parse(`<!doctype html>
<html lang="pt-BR">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Discord de mentira</title>
<h1>Discord de mentira</h1>
<p>Só existe em desenvolvimento. Entrar como:</p>
<ul>
{{range .}}<li><a href="{{.URL}}">{{.Label}}</a></li>
{{end}}</ul>
</html>
`))

// Page is the stand-in for Discord's authorization screen.
func (f *Fake) Page() (pattern string, handler http.Handler) {
	type link struct{ URL, Label string }
	return "GET " + fakePath, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		state := r.URL.Query().Get("state")
		back := func(params url.Values) string {
			params.Set("state", state)
			target := *f.callbackURL
			target.RawQuery = params.Encode()
			return target.String()
		}
		var links []link
		for _, p := range personas {
			links = append(links, link{
				back(url.Values{"code": {fakeCodePrefix + p.person.Username}}),
				p.person.DisplayName + " (" + p.note + ")",
			})
		}
		links = append(links, link{back(url.Values{"error": {"access_denied"}}), "Cancelar"})
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_ = fakePage.Execute(w, links)
	})
}
