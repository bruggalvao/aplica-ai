package config

import (
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/mail"
	"net/url"
	"regexp"
	"strconv"
	"strings"
)

const (
	VarEndereco = "API_ENDERECO"
	VarNivelLog = "API_NIVEL_LOG"

	VarEnvironment         = "API_AMBIENTE"
	VarPublicURL           = "API_URL_PUBLICA"
	VarPortalURL           = "PORTAL_URL"
	VarDatabaseURL         = "BANCO_URL"
	VarProxies             = "API_PROXIES"
	VarDiscordClientID     = "DISCORD_CLIENT_ID"
	VarDiscordClientSecret = "DISCORD_CLIENT_SECRET"
	VarDiscordServerID     = "DISCORD_SERVIDOR_ID"
	VarDiscordFake         = "DISCORD_FALSO"
	// VarInContainer lets the fake Discord listen on every address of a container,
	// whose ports Docker Compose publishes only on 127.0.0.1.
	VarInContainer = "API_EM_CONTAINER"
	// The owner variables open the first access of a portal without any account. They only work together.
	VarOwnerEmail = "DONO_EMAIL"
	VarOwnerCode  = "DONO_CODIGO"
)

// The code travels in the link after "#convite/", and a short one could be guessed.
var ownerCodePattern = regexp.MustCompile(`^[A-Za-z0-9_-]{32,}$`)

const (
	development = "desenvolvimento"
	production  = "producao"
)

type Config struct {
	Endereco string
	NivelLog slog.Level

	// PublicURL is the API address as the browser sees it, not the one it listens on.
	PublicURL   *url.URL
	PortalURL   *url.URL
	DatabaseURL string
	// Proxies is how many proxies of ours stand between the internet and the API.
	Proxies int
	Discord Discord
	// OwnerEmail and OwnerCode are both empty when the first access is not configured.
	OwnerEmail string
	OwnerCode  string
}

type Discord struct {
	Fake         bool
	ClientID     string
	ClientSecret string
	ServerID     string
}

func Carregar(buscar func(string) (string, bool)) (Config, error) {
	var cfg Config
	var erros []error

	obrigatoria := func(nome string) string {
		valor, _ := buscar(nome)
		if valor == "" {
			erros = append(erros, fmt.Errorf("falta a variável obrigatória %s", nome))
		}
		return valor
	}
	reject := func(format string, args ...any) { erros = append(erros, fmt.Errorf(format, args...)) }

	cfg.Endereco = obrigatoria(VarEndereco)
	listen, port, err := net.SplitHostPort(cfg.Endereco)
	if err == nil {
		_, err = strconv.ParseUint(port, 10, 16)
	}
	if err != nil && cfg.Endereco != "" {
		reject("a variável %s deve ter endereço e porta, como 127.0.0.1:8080", VarEndereco)
	}
	if nivel, _ := buscar(VarNivelLog); nivel != "" {
		if err := cfg.NivelLog.UnmarshalText([]byte(nivel)); err != nil {
			reject("a variável %s deve ser debug, info, warn ou error", VarNivelLog)
		}
	}

	environment, _ := buscar(VarEnvironment)
	if environment == "" {
		environment = production
	}
	if environment != development && environment != production {
		reject("a variável %s deve ser %s ou %s", VarEnvironment, development, production)
	}

	address := func(name string) *url.URL {
		raw := obrigatoria(name)
		if raw == "" {
			return nil
		}
		parsed, err := url.Parse(raw)
		if err != nil || !isOrigin(parsed) {
			reject("a variável %s deve ser um endereço como https://exemplo.com, sem caminho", name)
			return nil
		}
		return parsed
	}
	cfg.PublicURL, cfg.PortalURL = address(VarPublicURL), address(VarPortalURL)
	if cfg.PublicURL != nil && cfg.PortalURL != nil {
		switch {
		case cfg.PublicURL.Hostname() != cfg.PortalURL.Hostname():
			reject("as variáveis %s e %s devem ter o mesmo nome de host: o cookie da sessão não passa de um para o outro", VarPublicURL, VarPortalURL)
		case environment == production && (cfg.PublicURL.Scheme != "https" || cfg.PublicURL.Scheme != cfg.PortalURL.Scheme || cfg.PublicURL.Host != cfg.PortalURL.Host):
			reject("em %s, as variáveis %s e %s devem ser o mesmo endereço https", production, VarPublicURL, VarPortalURL)
		}
	}

	cfg.DatabaseURL = obrigatoria(VarDatabaseURL)

	// In production a wrong guess here would make everyone share one login limit, so it has no default.
	if proxies, _ := buscar(VarProxies); proxies != "" {
		count, err := strconv.Atoi(proxies)
		if err != nil || count < 0 {
			reject("a variável %s deve ser um número inteiro, a partir de 0", VarProxies)
		}
		cfg.Proxies = count
	} else if environment == production {
		obrigatoria(VarProxies)
	}

	if fake, _ := buscar(VarDiscordFake); fake != "" {
		on, err := strconv.ParseBool(fake)
		if err != nil {
			reject("a variável %s deve ser true ou false", VarDiscordFake)
		}
		cfg.Discord.Fake = on
	}
	inContainer := false
	if raw, _ := buscar(VarInContainer); raw != "" {
		on, err := strconv.ParseBool(raw)
		if err != nil {
			reject("a variável %s deve ser true ou false", VarInContainer)
		}
		inContainer = on
	}
	if cfg.Discord.Fake {
		if environment != development {
			reject("a variável %s só vale com %s=%s: com ela, qualquer pessoa entra", VarDiscordFake, VarEnvironment, development)
		}
		if !IsLocalHost(listen) && (!inContainer || listen != "0.0.0.0") {
			reject("com %s=true, a variável %s deve usar localhost ou 127.0.0.1", VarDiscordFake, VarEndereco)
		}
		for name, value := range map[string]*url.URL{VarPublicURL: cfg.PublicURL, VarPortalURL: cfg.PortalURL} {
			if value != nil && !IsLocalHost(value.Hostname()) {
				reject("com %s=true, a variável %s deve usar localhost ou 127.0.0.1", VarDiscordFake, name)
			}
		}
	} else {
		cfg.Discord.ClientID = obrigatoria(VarDiscordClientID)
		cfg.Discord.ClientSecret = obrigatoria(VarDiscordClientSecret)
		cfg.Discord.ServerID = obrigatoria(VarDiscordServerID)
		if _, err := strconv.ParseUint(cfg.Discord.ServerID, 10, 64); err != nil && cfg.Discord.ServerID != "" {
			reject("a variável %s deve ser o ID do servidor, só com números", VarDiscordServerID)
		}
	}
	cfg.OwnerEmail, _ = buscar(VarOwnerEmail)
	cfg.OwnerCode, _ = buscar(VarOwnerCode)
	if cfg.OwnerEmail != "" || cfg.OwnerCode != "" {
		if parsed, err := mail.ParseAddress(cfg.OwnerEmail); err != nil || parsed.Address != strings.TrimSpace(cfg.OwnerEmail) {
			reject("a variável %s deve ser só o e-mail, como voce@exemplo.com, e vai junto com %s", VarOwnerEmail, VarOwnerCode)
		}
		if !ownerCodePattern.MatchString(cfg.OwnerCode) {
			reject("a variável %s deve ter pelo menos 32 caracteres, só letras sem acento, números, - e _, e vai junto com %s", VarOwnerCode, VarOwnerEmail)
		}
	}
	return cfg, errors.Join(erros...)
}

// IsLocalHost reports whether the host only reaches this machine.
func IsLocalHost(host string) bool {
	return host == "localhost" || host == "127.0.0.1"
}

func isOrigin(u *url.URL) bool {
	return (u.Scheme == "http" || u.Scheme == "https") && u.Hostname() != "" && u.User == nil &&
		(u.Path == "" || u.Path == "/") && u.RawQuery == "" && u.Fragment == ""
}
