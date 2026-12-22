// Package api holds the OpenAPI contract.
package api

import _ "embed"

//go:embed openapi.yaml
var Spec []byte
