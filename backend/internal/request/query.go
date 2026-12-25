package request

import (
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/lucasmarujo/FastApply/backend/internal/problem"
)

const (
	MaxPage  = 1_000_000
	MaxLimit = 100
)

// Query reads filters and collects every wrong one, so the answer names them all.
type Query struct {
	values url.Values
	Wrong  []problem.Field
}

// ParseQuery answers the request itself when its query is not valid encoding.
func ParseQuery(w http.ResponseWriter, r *http.Request) (*Query, bool) {
	values, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		Refuse(w)
		return nil, false
	}
	return &Query{values: values}, true
}

func (q *Query) Get(name string) string { return q.values.Get(name) }

func (q *Query) Has(name string) bool { return q.values.Has(name) }

// Choice is empty when the filter is absent, and wrong when it is not one of the values.
func (q *Query) Choice(name string, values []string) string {
	value := q.values.Get(name)
	if q.values.Has(name) && !slices.Contains(values, value) {
		q.Wrong = append(q.Wrong, OneOf(name, values))
	}
	return value
}

// Bool is false unless the filter is true.
func (q *Query) Bool(name string) bool {
	return q.Choice(name, []string{"true", "false"}) == "true"
}

// Number takes the standard value when the filter is absent.
func (q *Query) Number(name string, standard, highest int) int {
	if !q.values.Has(name) {
		return standard
	}
	value, err := strconv.Atoi(q.values.Get(name))
	if err != nil || value < 1 || value > highest {
		q.Wrong = append(q.Wrong, problem.Field{Name: name, Message: fmt.Sprintf("Use um número inteiro de 1 a %d.", highest)})
	}
	return value
}

// Millis is a required instant in Unix milliseconds.
func (q *Query) Millis(name string) (int64, bool) {
	value, err := strconv.ParseInt(q.values.Get(name), 10, 64)
	if err != nil {
		q.Wrong = append(q.Wrong, problem.Field{Name: name, Message: "Envie um instante em milissegundos desde 1970."})
		return 0, false
	}
	return value, true
}

// Line is trimmed, and fits in one line of at most longest characters.
func Line(value string, longest int) (string, bool) {
	value = strings.TrimSpace(value)
	return value, utf8.ValidString(value) && utf8.RuneCountInString(value) <= longest && !strings.ContainsFunc(value, unicode.IsControl)
}

// Page is one page of a list, counted after the filters.
type Page[T any] struct {
	Items      []T   `json:"dados"`
	Number     int   `json:"pagina"`
	Limit      int   `json:"limite"`
	Count      int   `json:"quantidade"`
	Total      int64 `json:"total"`
	TotalPages int64 `json:"totalPaginas"`
}

func NewPage[T any](items []T, number, limit int, total int64) Page[T] {
	return Page[T]{
		Items:      items,
		Number:     number,
		Limit:      limit,
		Count:      len(items),
		Total:      total,
		TotalPages: (total + int64(limit) - 1) / int64(limit),
	}
}
