package config

import (
	"log/slog"
	"maps"
	"strings"
	"testing"
)

func ambiente(valores map[string]string) func(string) (string, bool) {
	return func(nome string) (string, bool) {
		valor, existe := valores[nome]
		return valor, existe
	}
}

func developmentWith(changes map[string]string) map[string]string {
	values := map[string]string{
		VarEndereco:    "127.0.0.1:8080",
		VarEnvironment: "desenvolvimento",
		VarPublicURL:   "http://localhost:8080",
		VarPortalURL:   "http://localhost:5173",
		VarDatabaseURL: "postgres://localhost/fastapply",
	}
	maps.Copy(values, changes)
	return values
}

func productionWith(changes map[string]string) map[string]string {
	values := map[string]string{
		VarEndereco:    ":8080",
		VarPublicURL:   "https://fastapply.test",
		VarPortalURL:   "https://fastapply.test",
		VarDatabaseURL: "postgres://banco/fastapply",
		VarProxies:     "2",
	}
	maps.Copy(values, changes)
	return values
}

func TestCarregar(t *testing.T) {
	cfg, err := Carregar(ambiente(developmentWith(map[string]string{VarNivelLog: "debug"})))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Endereco != "127.0.0.1:8080" || cfg.NivelLog != slog.LevelDebug ||
		cfg.PublicURL.String() != "http://localhost:8080" || cfg.PortalURL.String() != "http://localhost:5173" {
		t.Fatalf("configuração inesperada: %+v", cfg)
	}
}

// Production decides whether the API may change the tables: a missing variable must fall on the safe side.
func TestOnlyDevelopmentIsNotProduction(t *testing.T) {
	without := productionWith(nil)
	delete(without, VarEnvironment)
	for name, c := range map[string]struct {
		values map[string]string
		want   bool
	}{
		"missing":         {without, true},
		"producao":        {productionWith(map[string]string{VarEnvironment: "producao"}), true},
		"desenvolvimento": {developmentWith(nil), false},
	} {
		cfg, err := Carregar(ambiente(c.values))
		if err != nil {
			t.Fatal(err)
		}
		if cfg.Production != c.want {
			t.Errorf("%s: Production = %v, want %v", name, cfg.Production, c.want)
		}
	}
}

func TestCarregarUsaInfoQuandoNaoHaNivel(t *testing.T) {
	cfg, err := Carregar(ambiente(productionWith(nil)))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.NivelLog != slog.LevelInfo {
		t.Fatalf("nível = %v, esperado info", cfg.NivelLog)
	}
	if cfg.Proxies != 2 {
		t.Fatalf("configuração inesperada: %+v", cfg)
	}
}

func TestCarregarDizOQueEstaErradoSemMostrarValores(t *testing.T) {
	for nome, valores := range map[string]map[string]string{
		"ausente": {VarNivelLog: "valor-secreto"},
		"vazia":   {VarEndereco: "", VarNivelLog: "valor-secreto"},
	} {
		t.Run(nome, func(t *testing.T) {
			_, err := Carregar(ambiente(valores))
			if err == nil {
				t.Fatal("esperava erro")
			}
			for _, variavel := range []string{VarEndereco, VarNivelLog, VarPublicURL, VarPortalURL, VarDatabaseURL, VarProxies} {
				if !strings.Contains(err.Error(), variavel) {
					t.Errorf("o erro não cita %s: %v", variavel, err)
				}
			}
			if strings.Contains(err.Error(), "valor-secreto") {
				t.Errorf("o erro mostra o valor: %v", err)
			}
		})
	}
}

func TestListensOnTheHostingPortWhenThereIsNoAddress(t *testing.T) {
	for name, test := range map[string]struct {
		address, port, want string
	}{
		"only the port":    {"", "3000", ":3000"},
		"only the address": {"127.0.0.1:8080", "", "127.0.0.1:8080"},
		"the address wins": {"127.0.0.1:8080", "3000", "127.0.0.1:8080"},
	} {
		t.Run(name, func(t *testing.T) {
			cfg, err := Carregar(ambiente(productionWith(map[string]string{VarEndereco: test.address, VarPort: test.port})))
			if err != nil {
				t.Fatal(err)
			}
			if cfg.Endereco != test.want {
				t.Fatalf("address = %q, want %q", cfg.Endereco, test.want)
			}
		})
	}
}

func TestInvalidValuesAreRefusedWithoutBeingShown(t *testing.T) {
	const secret = "valor-secreto"
	for name, test := range map[string]struct {
		values   map[string]string
		variable string
	}{
		"unknown environment":        {developmentWith(map[string]string{VarEnvironment: secret}), VarEnvironment},
		"public URL is not a URL":    {developmentWith(map[string]string{VarPublicURL: secret}), VarPublicURL},
		"public URL with a password": {developmentWith(map[string]string{VarPublicURL: "http://a:" + secret + "@localhost"}), VarPublicURL},
		"portal URL with a path":     {developmentWith(map[string]string{VarPortalURL: "http://localhost/" + secret}), VarPortalURL},
		"proxies is not a number":    {productionWith(map[string]string{VarProxies: secret}), VarProxies},
		"address without a port":     {productionWith(map[string]string{VarEndereco: secret}), VarEndereco},
		"port is not a number":       {productionWith(map[string]string{VarEndereco: "127.0.0.1:" + secret}), VarEndereco},
		"port out of range":          {productionWith(map[string]string{VarEndereco: ":70000"}), VarEndereco},
		"PORT is not a number":       {productionWith(map[string]string{VarEndereco: "", VarPort: secret}), VarPort},
		"PORT out of range":          {productionWith(map[string]string{VarEndereco: "", VarPort: "70000"}), VarPort},
		"proxies is negative":        {productionWith(map[string]string{VarProxies: "-1"}), VarProxies},
		"hosts differ":               {developmentWith(map[string]string{VarPortalURL: "http://127.0.0.1:5173"}), VarPortalURL},
		"production without https": {productionWith(map[string]string{
			VarPublicURL: "http://fastapply.test", VarPortalURL: "http://fastapply.test",
		}), VarPublicURL},
		"production on two origins": {productionWith(map[string]string{VarPublicURL: "https://fastapply.test:8443"}), VarPublicURL},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := Carregar(ambiente(test.values))
			if err == nil {
				t.Fatal("expected an error")
			}
			if !strings.Contains(err.Error(), test.variable) {
				t.Errorf("the error does not name %s: %v", test.variable, err)
			}
			if strings.Contains(err.Error(), secret) {
				t.Errorf("the error shows the value: %v", err)
			}
		})
	}
}

func TestEveryInvalidVariableIsNamedAtOnce(t *testing.T) {
	_, err := Carregar(ambiente(productionWith(map[string]string{
		VarEndereco: "x", VarEnvironment: "x", VarProxies: "x",
	})))
	if err == nil {
		t.Fatal("expected an error")
	}
	for _, variable := range []string{VarEndereco, VarEnvironment, VarProxies} {
		if !strings.Contains(err.Error(), variable) {
			t.Errorf("the error does not name %s: %v", variable, err)
		}
	}
}

const ownerCode = "0123456789abcdef0123456789ABCDEF-_"

func TestOwnerVariablesAreOptionalAndComeTogether(t *testing.T) {
	cfg, err := Carregar(ambiente(productionWith(map[string]string{VarOwnerEmail: "Dona@Exemplo.com", VarOwnerCode: ownerCode})))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.OwnerEmail != "Dona@Exemplo.com" || cfg.OwnerCode != ownerCode {
		t.Errorf("unexpected owner: %q %q", cfg.OwnerEmail, cfg.OwnerCode)
	}
	// The .env.example leaves both empty.
	if _, err := Carregar(ambiente(developmentWith(map[string]string{VarOwnerEmail: "", VarOwnerCode: ""}))); err != nil {
		t.Errorf("empty owner variables were refused: %v", err)
	}
}

func TestOwnerEmailAcceptsCommonSpacesAtTheEnds(t *testing.T) {
	email := " \t Ana.Silva+vagas@Exemplo.com \r\n"
	cfg, err := Carregar(ambiente(developmentWith(map[string]string{VarOwnerEmail: email, VarOwnerCode: ownerCode})))
	if err != nil || cfg.OwnerEmail != email {
		t.Errorf("got %q, %v", cfg.OwnerEmail, err)
	}
}

// A guessable code would let a stranger become the owner, and half a configuration would silently do nothing.
func TestWrongOwnerVariablesStopTheAPIWithoutBeingShown(t *testing.T) {
	cases := map[string]struct {
		email, code, named string
	}{
		"only the email":    {email: "secret@exemplo.com", named: VarOwnerCode},
		"only the code":     {code: "secret" + ownerCode, named: VarOwnerEmail},
		"short code":        {email: "secret@exemplo.com", code: "secret-012345678901234567890123", named: VarOwnerCode},
		"code with accent":  {email: "secret@exemplo.com", code: "secret-é" + ownerCode, named: VarOwnerCode},
		"code with a space": {email: "secret@exemplo.com", code: "secret " + ownerCode, named: VarOwnerCode},
		"code with a plus":  {email: "secret@exemplo.com", code: "secret+" + ownerCode, named: VarOwnerCode},
		"not an email":      {email: "secret-exemplo.com", code: ownerCode, named: VarOwnerEmail},
		"name and email":    {email: "Secret <secret@exemplo.com>", code: ownerCode, named: VarOwnerEmail},
		// Invisible or lookalike: the owner account would not be the address that was read.
		"zero width space":         {email: "secret\u200b@exemplo.com", code: ownerCode, named: VarOwnerEmail},
		"soft hyphen":              {email: "sec\u00adret@exemplo.com", code: ownerCode, named: VarOwnerEmail},
		"cyrillic letter":          {email: "secret@\u0435xemplo.com", code: ownerCode, named: VarOwnerEmail},
		"kelvin sign":              {email: "secret\u212a@exemplo.com", code: ownerCode, named: VarOwnerEmail},
		"accented letter":          {email: "secret\u00e1@exemplo.com", code: ownerCode, named: VarOwnerEmail},
		"no-break space inside":    {email: "secret\u00a0silva@exemplo.com", code: ownerCode, named: VarOwnerEmail},
		"no-break space at an end": {email: "secret@exemplo.com\u00a0", code: ownerCode, named: VarOwnerEmail},
		"control character":        {email: "secret\u0007@exemplo.com", code: ownerCode, named: VarOwnerEmail},
		"email too long":           {email: "secret" + strings.Repeat("a", 250) + "@exemplo.com", code: ownerCode, named: VarOwnerEmail},
	}
	for name, test := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := Carregar(ambiente(developmentWith(map[string]string{VarOwnerEmail: test.email, VarOwnerCode: test.code})))
			if err == nil {
				t.Fatal("expected an error")
			}
			if !strings.Contains(err.Error(), test.named) {
				t.Errorf("the error does not name %s: %v", test.named, err)
			}
			if strings.Contains(strings.ToLower(err.Error()), "secret") {
				t.Errorf("the error shows the value: %v", err)
			}
		})
	}
}

// 32 is the promise made in the README, and `openssl rand -hex 16` gives exactly that.
func TestOwnerCodeOfExactlyThirtyTwoCharactersIsEnough(t *testing.T) {
	code := strings.Repeat("a1", 16)
	cfg, err := Carregar(ambiente(developmentWith(map[string]string{VarOwnerEmail: "dona@exemplo.com", VarOwnerCode: code})))
	if err != nil || cfg.OwnerCode != code {
		t.Errorf("a code of %d characters was refused: %v", len(code), err)
	}
}

const emergencyCode = "emergency-code-0123456789ABCDEF_-"

// The owner who forgot the password needs it with the first access long since turned off.
func TestEmergencyCodeIsOptionalAndDoesNotNeedTheOwnerEmail(t *testing.T) {
	for name, code := range map[string]string{"set": emergencyCode, "32 characters": strings.Repeat("a1", 16), "empty": ""} {
		cfg, err := Carregar(ambiente(productionWith(map[string]string{VarOwnerPasswordCode: code})))
		if err != nil || cfg.OwnerPasswordCode != code {
			t.Errorf("%s: got %q, %v", name, cfg.OwnerPasswordCode, err)
		}
	}
	both := map[string]string{VarOwnerEmail: "dona@exemplo.com", VarOwnerCode: ownerCode, VarOwnerPasswordCode: emergencyCode}
	if _, err := Carregar(ambiente(productionWith(both))); err != nil {
		t.Errorf("two different codes were refused: %v", err)
	}
}

// Whoever guesses the code takes the account of the owner.
func TestWrongEmergencyCodeStopsTheAPIWithoutBeingShown(t *testing.T) {
	for name, code := range map[string]string{
		"short":             "secret-012345678901234567890123",
		"with accent":       "secret-é" + emergencyCode,
		"with a space":      "secret " + emergencyCode,
		"with a plus":       "secret+" + emergencyCode,
		"with a newline":    "secret" + emergencyCode + "\n",
		"same as the other": "secret" + ownerCode,
	} {
		t.Run(name, func(t *testing.T) {
			_, err := Carregar(ambiente(developmentWith(map[string]string{
				VarOwnerEmail: "dona@exemplo.com", VarOwnerCode: "secret" + ownerCode, VarOwnerPasswordCode: code,
			})))
			if err == nil {
				t.Fatal("expected an error")
			}
			if !strings.Contains(err.Error(), VarOwnerPasswordCode) {
				t.Errorf("the error does not name %s: %v", VarOwnerPasswordCode, err)
			}
			if strings.Contains(err.Error(), "secret") {
				t.Errorf("the error shows the value: %v", err)
			}
		})
	}
}
