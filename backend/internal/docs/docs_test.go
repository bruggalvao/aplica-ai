package docs_test

import (
	"bytes"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/lucasmarujo/FastApply/backend/api"
	"github.com/lucasmarujo/FastApply/backend/internal/docs"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

func get(t *testing.T, path string) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	handler := servidor.Novo(slog.New(slog.DiscardHandler), docs.Routes()...).Handler
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
	if recorder.Code != http.StatusOK {
		t.Fatalf("%s answered %d", path, recorder.Code)
	}
	return recorder
}

func TestSwaggerPageLoadsEverythingFromTheAPI(t *testing.T) {
	page := get(t, "/docs")
	if policy := page.Header().Get("Content-Security-Policy"); !strings.Contains(policy, "default-src 'self'") {
		t.Errorf("Content-Security-Policy = %q", policy)
	}
	if !strings.Contains(page.Body.String(), "/openapi.yaml") {
		t.Error("the page does not read the contract")
	}
	assets := regexp.MustCompile(`(?:src|href)="([^"]+)"`).FindAllStringSubmatch(page.Body.String(), -1)
	if len(assets) == 0 {
		t.Fatal("the page loads no assets")
	}
	for _, asset := range assets {
		if !strings.HasPrefix(asset[1], "/docs/") {
			t.Errorf("the page loads %s", asset[1])
			continue
		}
		get(t, asset[1])
	}
}

func TestContractIsPublished(t *testing.T) {
	if !bytes.Equal(get(t, "/openapi.yaml").Body.Bytes(), api.Spec) {
		t.Error("the published contract is not the one in the repository")
	}
}
