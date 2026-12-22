// Package apitest checks what the API does against its contract.
package apitest

import (
	"bytes"
	"encoding/json"
	"io"
	"mime"
	"net/http"
	"slices"
	"strconv"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"

	"github.com/lucasmarujo/FastApply/backend/api"
)

func Load(t *testing.T) *openapi3.T {
	t.Helper()
	spec, err := openapi3.NewLoader().LoadFromData(api.Spec)
	if err != nil {
		t.Fatal(err)
	}
	if err := spec.Validate(t.Context()); err != nil {
		t.Fatal(err)
	}
	return spec
}

// Patterns lists the documented operations the way http.ServeMux writes them.
func Patterns(spec *openapi3.T) []string {
	var patterns []string
	for path, item := range spec.Paths.Map() {
		for method := range item.Operations() {
			patterns = append(patterns, method+" "+path)
		}
	}
	slices.Sort(patterns)
	return patterns
}

// CheckResponse fails the test when the response is not a documented one. The body stays readable.
func CheckResponse(t *testing.T, spec *openapi3.T, response *http.Response) {
	t.Helper()
	request := response.Request
	label := request.Method + " " + request.URL.Path
	operation := find(spec, request)
	if operation == nil {
		t.Errorf("%s is not in the contract", label)
		return
	}
	label += " -> " + strconv.Itoa(response.StatusCode)
	documented := operation.Responses.Value(strconv.Itoa(response.StatusCode))
	if documented == nil {
		t.Errorf("%s is not in the contract", label)
		return
	}
	for name, header := range documented.Value.Headers {
		if header.Value.Required && response.Header.Get(name) == "" {
			t.Errorf("%s came without the %s header", label, name)
		}
	}

	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	_ = response.Body.Close()
	response.Body = io.NopCloser(bytes.NewReader(body))
	if len(documented.Value.Content) == 0 {
		return
	}
	mediaType, _, _ := mime.ParseMediaType(response.Header.Get("Content-Type"))
	media := documented.Value.Content[mediaType]
	if media == nil {
		t.Errorf("%s came as %q, which is not in the contract", label, mediaType)
		return
	}
	var value any
	if err := json.Unmarshal(body, &value); err != nil {
		t.Errorf("%s has invalid JSON: %v", label, err)
		return
	}
	if err := media.Schema.Value.VisitJSON(value, openapi3.EnableJSONSchema2020(), openapi3.EnableFormatValidation()); err != nil {
		t.Errorf("%s is outside the contract: %v", label, err)
	}
}

func find(spec *openapi3.T, request *http.Request) *openapi3.Operation {
	mux := http.NewServeMux()
	for _, pattern := range Patterns(spec) {
		mux.Handle(pattern, http.NotFoundHandler())
	}
	_, pattern := mux.Handler(request)
	for path, item := range spec.Paths.Map() {
		for method, operation := range item.Operations() {
			if method+" "+path == pattern {
				return operation
			}
		}
	}
	return nil
}
