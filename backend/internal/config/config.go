package config

import (
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/url"
	"regexp"
	"strconv"

	"github.com/lucasmarujo/FastApply/backend/internal/emailaddress"
)

const (
	VarEndereco = "API_ENDERECO"
	VarNivelLog = "API_NIVEL_LOG"
	// VarPort comes from the hosting, which picks the port. VarEndereco wins over it.
	VarPort = "PORT"

	VarEnvironment = "API_AMBIENTE"
	VarPublicURL   = "API_URL_PUBLICA"
	VarPortalURL   = "PORTAL_URL"
	VarDatabaseURL = "BANCO_URL"
	VarProxies     = "API_PROXIES"
	// The owner variables open the first access of a portal without any account. They only work together.
	VarOwnerEmail = "DONO_EMAIL"
	VarOwnerCode  = "DONO_CODIGO"
	// VarOwnerPasswordCode is the emergency code for the owner who forgot the password.
	VarOwnerPasswordCode = "DONO_CODIGO_SENHA"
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
	// Production only checks the migrations. Development applies them when the API starts.
	Production bool

	// PublicURL is the API address as the browser sees it, not the one it listens on.
	PublicURL   *url.URL
	PortalURL   *url.URL
	DatabaseURL string
	// Proxies is how many proxies of ours stand between the internet and the API.
	Proxies int
	// OwnerEmail and OwnerCode are both empty when the first access is not configured.
	OwnerEmail string
	OwnerCode  string
	// OwnerPasswordCode is empty when the emergency way in is off, which is the normal state.
	OwnerPasswordCode string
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

	hostingPort, _ := buscar(VarPort)
	if address, _ := buscar(VarEndereco); address == "" && hostingPort != "" {
		cfg.Endereco = ":" + hostingPort
		if !isPort(hostingPort) {
			reject("a variável %s deve ser um número de porta, como 8080", VarPort)
		}
	} else if cfg.Endereco = obrigatoria(VarEndereco); cfg.Endereco != "" {
		if _, port, err := net.SplitHostPort(cfg.Endereco); err != nil || !isPort(port) {
			reject("a variável %s deve ter endereço e porta, como 127.0.0.1:8080", VarEndereco)
		}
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
	cfg.Production = environment != development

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

	cfg.OwnerEmail, _ = buscar(VarOwnerEmail)
	cfg.OwnerCode, _ = buscar(VarOwnerCode)
	if cfg.OwnerEmail != "" || cfg.OwnerCode != "" {
		if _, ok := emailaddress.Clean(cfg.OwnerEmail); !ok {
			reject("a variável %s deve ser só o e-mail, como voce@exemplo.com, e vai junto com %s", VarOwnerEmail, VarOwnerCode)
		}
		if !ownerCodePattern.MatchString(cfg.OwnerCode) {
			reject("a variável %s deve ter pelo menos 32 caracteres, só letras sem acento, números, - e _, e vai junto com %s", VarOwnerCode, VarOwnerEmail)
		}
	}
	// It does not go with the owner email: the account already exists when the password is forgotten.
	cfg.OwnerPasswordCode, _ = buscar(VarOwnerPasswordCode)
	if code := cfg.OwnerPasswordCode; code != "" && (!ownerCodePattern.MatchString(code) || code == cfg.OwnerCode) {
		reject("a variável %s deve ter pelo menos 32 caracteres, só letras sem acento, números, - e _, e ser diferente de %s", VarOwnerPasswordCode, VarOwnerCode)
	}
	return cfg, errors.Join(erros...)
}

func isPort(value string) bool {
	_, err := strconv.ParseUint(value, 10, 16)
	return err == nil
}

func isOrigin(u *url.URL) bool {
	return (u.Scheme == "http" || u.Scheme == "https") && u.Hostname() != "" && u.User == nil &&
		(u.Path == "" || u.Path == "/") && u.RawQuery == "" && u.Fragment == ""
}
