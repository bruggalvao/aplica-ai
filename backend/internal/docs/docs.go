// Package docs serves the contract and the Swagger UI that reads it.
package docs

import (
	"net/http"

	"github.com/swaggest/swgui"
	"github.com/swaggest/swgui/v5emb"

	"github.com/lucasmarujo/FastApply/backend/api"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

const (
	specPath = "/openapi.yaml"
	uiPath   = "/docs"
	// Swagger UI starts from an inline script. Everything else has to come from the API itself.
	policy = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'"
)

func Routes() []servidor.Route {
	ui := v5emb.NewHandlerWithConfig(swgui.Config{
		Title:       "FastApply API",
		SwaggerJSON: specPath,
		BasePath:    uiPath,
		ShowTopBar:  true,
	})
	page := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", policy)
		ui.ServeHTTP(w, r)
	})
	return []servidor.Route{
		{Pattern: "GET " + specPath, Handler: http.HandlerFunc(spec)},
		{Pattern: "GET " + uiPath, Handler: page},
		{Pattern: "GET " + uiPath + "/", Handler: page},
	}
}

func spec(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/yaml")
	_, _ = w.Write(api.Spec)
}
