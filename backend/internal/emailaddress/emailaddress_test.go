package emailaddress

import (
	"strings"
	"testing"
)

func TestCleanKeepsOnlyAPlainVisibleAddress(t *testing.T) {
	for raw, want := range map[string]string{
		"ana@exemplo.com":                    "ana@exemplo.com",
		" \tAna.Silva+vagas@Exemplo.com\r\n": "Ana.Silva+vagas@Exemplo.com",
	} {
		if got, ok := Clean(raw); !ok || got != want {
			t.Errorf("Clean(%q) = %q, %t; want %q, true", raw, got, ok, want)
		}
	}

	for name, raw := range map[string]string{
		"empty":            "",
		"name and address": "Ana <ana@exemplo.com>",
		"two addresses":    "ana@exemplo.com, bia@exemplo.com",
		"space inside":     "ana @exemplo.com",
		"zero width space": "ana\u200b@exemplo.com",
		"no-break space":   "\u00a0ana@exemplo.com",
		"Kelvin sign":      "\u212Aim@exemplo.com",
		"Cyrillic a":       "\u0430na@exemplo.com",
		"delete character": "ana\x7f@exemplo.com",
		"too long":         strings.Repeat("a", MaxBytes) + "@exemplo.com",
	} {
		if _, ok := Clean(raw); ok {
			t.Errorf("%s: Clean(%q) accepted it", name, raw)
		}
	}
}
