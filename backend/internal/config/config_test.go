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
		VarDiscordFake: "true",
	}
	maps.Copy(values, changes)
	return values
}

func productionWith(changes map[string]string) map[string]string {
	values := map[string]string{
		VarEndereco:            ":8080",
		VarPublicURL:           "https://fastapply.test",
		VarPortalURL:           "https://fastapply.test",
		VarDatabaseURL:         "postgres://banco/fastapply",
		VarProxies:             "2",
		VarDiscordClientID:     "id",
		VarDiscordClientSecret: "segredo",
		VarDiscordServerID:     "42",
	}
	maps.Copy(values, changes)
	return values
}

func TestCarregar(t *testing.T) {
	cfg, err := Carregar(ambiente(developmentWith(map[string]string{VarNivelLog: "debug"})))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Endereco != "127.0.0.1:8080" || cfg.NivelLog != slog.LevelDebug || !cfg.Discord.Fake ||
		cfg.PublicURL.String() != "http://localhost:8080" || cfg.PortalURL.String() != "http://localhost:5173" {
		t.Fatalf("configuração inesperada: %+v", cfg)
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
	if cfg.Discord != (Discord{ClientID: "id", ClientSecret: "segredo", ServerID: "42"}) || cfg.Proxies != 2 {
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
			for _, variavel := range []string{
				VarEndereco, VarNivelLog, VarPublicURL, VarPortalURL, VarDatabaseURL,
				VarDiscordClientID, VarDiscordClientSecret, VarDiscordServerID, VarProxies,
			} {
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
		"fake is not a boolean":      {developmentWith(map[string]string{VarDiscordFake: secret}), VarDiscordFake},
		"proxies is not a number":    {productionWith(map[string]string{VarProxies: secret}), VarProxies},
		"address without a port":     {productionWith(map[string]string{VarEndereco: secret}), VarEndereco},
		"port is not a number":       {productionWith(map[string]string{VarEndereco: "127.0.0.1:" + secret}), VarEndereco},
		"port out of range":          {productionWith(map[string]string{VarEndereco: ":70000"}), VarEndereco},
		"server is not a number":     {productionWith(map[string]string{VarDiscordServerID: secret}), VarDiscordServerID},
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
		VarEndereco: "x", VarEnvironment: "x", VarDiscordServerID: "x",
	})))
	if err == nil {
		t.Fatal("expected an error")
	}
	for _, variable := range []string{VarEndereco, VarEnvironment, VarDiscordServerID} {
		if !strings.Contains(err.Error(), variable) {
			t.Errorf("the error does not name %s: %v", variable, err)
		}
	}
}

func TestFakeDiscordOnlyStartsInLocalDevelopment(t *testing.T) {
	for name, changes := range map[string]map[string]string{
		"production":         {VarEnvironment: "producao"},
		"environment absent": {VarEnvironment: ""},
		"listens on all":     {VarEndereco: "0.0.0.0:8080"},
		"listens on any":     {VarEndereco: ":8080"},
		"public address":     {VarPublicURL: "http://fastapply.test", VarPortalURL: "http://fastapply.test"},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := Carregar(ambiente(developmentWith(changes)))
			if err == nil || !strings.Contains(err.Error(), VarDiscordFake) {
				t.Fatalf("expected an error about %s, got %v", VarDiscordFake, err)
			}
		})
	}
}

func TestFakeDiscordListensOnAllAddressesOnlyInAContainer(t *testing.T) {
	cfg, err := Carregar(ambiente(developmentWith(map[string]string{
		VarEndereco: "0.0.0.0:8080", VarInContainer: "true",
	})))
	if err != nil || cfg.Endereco != "0.0.0.0:8080" {
		t.Fatalf("expected the container to listen on 0.0.0.0:8080, got %q and %v", cfg.Endereco, err)
	}
	for name, changes := range map[string]map[string]string{
		"not in a container": {VarEndereco: "0.0.0.0:8080", VarInContainer: "false"},
		"any address":        {VarEndereco: ":8080", VarInContainer: "true"},
		"public address":     {VarEndereco: "0.0.0.0:8080", VarInContainer: "true", VarPublicURL: "http://fastapply.test", VarPortalURL: "http://fastapply.test"},
	} {
		t.Run(name, func(t *testing.T) {
			_, err := Carregar(ambiente(developmentWith(changes)))
			if err == nil || !strings.Contains(err.Error(), VarDiscordFake) {
				t.Fatalf("expected an error about %s, got %v", VarDiscordFake, err)
			}
		})
	}
}

func TestInContainerMustBeABoolean(t *testing.T) {
	_, err := Carregar(ambiente(developmentWith(map[string]string{VarInContainer: "sim"})))
	if err == nil || !strings.Contains(err.Error(), VarInContainer) {
		t.Fatalf("expected an error about %s, got %v", VarInContainer, err)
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
