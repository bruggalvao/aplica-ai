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
	maxName  = 200
	maxNotes = 10_000
	// FirstStage is where every application starts.
	FirstStage = "enviada"
)

var (
	platforms = []string{"LinkedIn", "Gupy", "Ashby", "Greenhouse", "Lever"}
	stages    = []string{FirstStage, "entrevista", "triagem", "tecnica", "final", "oferta", "recusada"}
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
		if first, _ := request.Read[string](body, "etapa"); first != FirstStage {
			wrong = append(wrong, request.OneOf("etapa", []string{FirstStage}))
		}
	}
	return input, wrong
}

// Searchable drops accents and case, so a search finds a word written either way.
func Searchable(text string) string {
	return strings.ToLower(strings.Map(func(r rune) rune {
		if r >= '̀' && r <= 'ͯ' {
			return -1
		}
		return r
	}, norm.NFD.String(text)))
}
