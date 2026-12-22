package application

import (
	"fmt"
	"slices"
	"strings"

	"golang.org/x/text/unicode/norm"

	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

const (
	maxName    = 200
	maxNotes   = 10_000
	firstStage = "enviada"
)

var (
	platforms = []string{"LinkedIn", "Gupy", "Ashby", "Greenhouse", "Lever"}
	stages    = []string{firstStage, "triagem", "tecnica", "final", "oferta", "recusada"}
)

type newApplication struct{ company, role, platform string }

func readNew(body request.Fields) (input newApplication, wrong []problem.Field) {
	name := func(field string) string {
		value, _ := request.Read[string](body, field)
		value, ok := request.Line(value, maxName)
		if !ok || value == "" {
			wrong = append(wrong, problem.Field{Name: field, Message: fmt.Sprintf("Escreva um texto de 1 a %d caracteres, em uma linha.", maxName)})
		}
		return value
	}
	input.company, input.role = name("empresa"), name("cargo")
	input.platform, _ = request.Read[string](body, "plataforma")
	if !slices.Contains(platforms, input.platform) {
		wrong = append(wrong, request.OneOf("plataforma", platforms))
	}
	if _, sent := body["etapa"]; sent {
		if first, _ := request.Read[string](body, "etapa"); first != firstStage {
			wrong = append(wrong, request.OneOf("etapa", []string{firstStage}))
		}
	}
	return input, wrong
}

// searchable drops accents and case the way the portal does in frontend/src/dominio/funil.ts.
func searchable(text string) string {
	return strings.ToLower(strings.Map(func(r rune) rune {
		if r >= '̀' && r <= 'ͯ' {
			return -1
		}
		return r
	}, norm.NFD.String(text)))
}
