package application

import (
	"fmt"

	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

const (
	defaultLimit = 20
	maxSearch    = 200
)

// filter leaves empty what the person did not choose.
type filter struct {
	search          string
	stage           string
	platform        string
	includeArchived bool
	page            int
	limit           int
}

func readFilter(query *request.Query) (f filter) {
	search, ok := request.Line(query.Get("busca"), maxSearch)
	if !ok {
		query.Wrong = append(query.Wrong, problem.Field{Name: "busca", Message: fmt.Sprintf("Escreva um texto de até %d caracteres, em uma linha.", maxSearch)})
	}
	f.search = Searchable(search)
	f.stage = query.Choice("etapa", stages)
	f.platform = query.Choice("plataforma", platforms)
	f.includeArchived = query.Bool("incluirArquivadas")
	f.page = query.Number("pagina", 1, request.MaxPage)
	f.limit = query.Number("limite", defaultLimit, request.MaxLimit)
	return f
}
