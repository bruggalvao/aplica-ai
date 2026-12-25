package profile

import (
	"fmt"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

const (
	maxRoles       = 10
	maxCustomRoles = 5
	minCustomRole  = 2
	maxCustomRole  = 60
	maxCity        = 80
	maxHours       = 2
	hybrid         = "hibrido"
	onSite         = "presencial"
)

var (
	levels    = []string{"junior", "pleno", "senior"}
	workModes = []string{"remoto", hybrid, onSite}
)

// read collects every wrong field, each with its first problem, so the person fixes all of them at once.
func (c catalog) read(body request.Fields) (input queries.SaveProfileParams, wrong []problem.Field) {
	check := func(field, message string) {
		if message != "" {
			wrong = append(wrong, problem.Field{Name: field, Message: message})
		}
	}
	var message string

	// Both lists count together, so the typed roles are read first.
	customRoles, customMessage := c.readCustomRoles(body)
	input.CustomRoles = customRoles
	input.Roles, message = c.readRoles(body, len(customRoles))
	check("cargos", message)
	check("cargos_proprios", customMessage)

	input.Levels, message = readChoices(body, "niveis", levels, "Escolha pelo menos um nível.")
	check("niveis", message)
	input.WorkModes, message = readChoices(body, "modalidades", workModes, "Escolha pelo menos uma modalidade.")
	check("modalidades", message)

	var ok bool
	if input.AcceptsAbroad, ok = request.Read[bool](body, "aceita_exterior"); !ok {
		check("aceita_exterior", "Use true ou false.")
	}
	needsCity := slices.Contains(input.WorkModes, hybrid) || slices.Contains(input.WorkModes, onSite)
	input.City, message = readCity(body, needsCity)
	check("cidade", message)
	input.SearchHours, message = readHours(body)
	check("horarios", message)
	return input, wrong
}

func (c catalog) readRoles(body request.Fields, customRoles int) (roles []string, message string) {
	roles, ok := request.Read[[]string](body, "cargos")
	switch {
	case !ok:
		return nil, "Envie a lista de códigos dos cargos."
	case len(roles)+customRoles == 0:
		return nil, "Escolha ou escreva pelo menos um cargo."
	case len(roles)+customRoles > maxRoles:
		return nil, fmt.Sprintf("Escolha até %d cargos, contando os escritos à mão.", maxRoles)
	case slices.ContainsFunc(roles, func(id string) bool { return !c.ids[id] }):
		return nil, "Um dos cargos não existe na lista."
	case repeats(roles):
		return nil, "Há um cargo repetido."
	}
	return roles, ""
}

// readCustomRoles returns the list even when a role in it is wrong, because what the person typed still counts as a role.
func (c catalog) readCustomRoles(body request.Fields) (roles []string, message string) {
	roles, ok := request.Read[[]string](body, "cargos_proprios")
	if !ok {
		return nil, "Envie a lista de cargos escritos à mão, mesmo vazia."
	}
	if len(roles) > maxCustomRoles {
		return roles, fmt.Sprintf("Escreva até %d cargos.", maxCustomRoles)
	}
	written := make([]string, len(roles))
	for i, name := range roles {
		// The spaces go before the count, but never a line break in the middle.
		name, ok := request.Line(name, request.MaxBody)
		name = strings.Join(strings.Fields(name), " ")
		size := utf8.RuneCountInString(name)
		if !ok || size < minCustomRole || size > maxCustomRole || !hasText(name) {
			return roles, fmt.Sprintf("Escreva cada cargo com %d a %d caracteres, em uma linha.", minCustomRole, maxCustomRole)
		}
		if listed, found := c.byName[plain(name)]; found {
			return roles, "Este cargo já está na lista: " + listed + "."
		}
		roles[i], written[i] = name, plain(name)
	}
	if repeats(written) {
		return roles, "Há um cargo repetido."
	}
	return roles, ""
}

func readChoices(body request.Fields, field string, options []string, whenEmpty string) (chosen []string, message string) {
	chosen, _ = request.Read[[]string](body, field)
	switch {
	case len(chosen) == 0:
		return nil, whenEmpty
	case slices.ContainsFunc(chosen, func(value string) bool { return !slices.Contains(options, value) }):
		return chosen, request.OneOf(field, options).Message
	case repeats(chosen):
		return chosen, "Há um valor repetido."
	}
	return chosen, ""
}

func readCity(body request.Fields, needed bool) (city, message string) {
	city, sent := request.Read[string](body, "cidade")
	city, ok := request.Line(city, maxCity)
	switch {
	case !sent || !ok || city != "" && !hasText(city):
		return "", fmt.Sprintf("Escreva a cidade com até %d caracteres, em uma linha.", maxCity)
	case city == "" && needed:
		return "", "Diga a cidade para vagas híbridas ou presenciais."
	}
	return city, ""
}

func readHours(body request.Fields) (hours []int16, message string) {
	// Pointers tell a null, which is wrong, from midnight.
	sent, ok := request.Read[[]*int](body, "horarios")
	if !ok || len(sent) == 0 || len(sent) > maxHours {
		return nil, fmt.Sprintf("Escolha de 1 a %d horários, em hora cheia.", maxHours)
	}
	for _, hour := range sent {
		if hour == nil || *hour < 0 || *hour > 23 {
			return nil, "Use horas cheias, de 0 a 23."
		}
		hours = append(hours, int16(*hour))
	}
	if repeats(hours) {
		return nil, "Os dois horários são iguais."
	}
	slices.Sort(hours)
	return hours, ""
}

func hasText(value string) bool {
	return strings.ContainsFunc(value, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsNumber(r) })
}

func repeats[T comparable](values []T) bool {
	seen := make(map[T]bool, len(values))
	for _, value := range values {
		if seen[value] {
			return true
		}
		seen[value] = true
	}
	return false
}
