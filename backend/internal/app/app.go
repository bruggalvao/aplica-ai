// Package app wires the API together from its configuration.
package app

import (
	"log/slog"
	"net"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/internal/application"
	"github.com/lucasmarujo/FastApply/backend/internal/auth"
	"github.com/lucasmarujo/FastApply/backend/internal/config"
	"github.com/lucasmarujo/FastApply/backend/internal/discord"
	"github.com/lucasmarujo/FastApply/backend/internal/docs"
	"github.com/lucasmarujo/FastApply/backend/internal/interview"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

func Routes(cfg config.Config, pool *pgxpool.Pool, log *slog.Logger) []servidor.Route {
	authConfig := auth.Config{
		PublicURL:  cfg.PublicURL,
		PortalURL:  cfg.PortalURL,
		Proxies:    cfg.Proxies,
		OwnerEmail: cfg.OwnerEmail,
		OwnerCode:  cfg.OwnerCode,
	}
	callbackURL := cfg.PublicURL.JoinPath(auth.CallbackPath)
	if !cfg.Discord.Fake {
		client := discord.NewClient(cfg.Discord.ClientID, cfg.Discord.ClientSecret, cfg.Discord.ServerID, callbackURL)
		return append(accountRoutes(authConfig, client, pool, log), docs.Routes()...)
	}

	fake := discord.NewFake(cfg.PublicURL, callbackURL)
	pattern, page := fake.Page()
	routes := accountRoutes(authConfig, fake, pool, log)
	routes = append(routes, servidor.Route{Pattern: pattern, Handler: page})
	for i := range routes {
		routes[i].Handler = localOnly(routes[i].Handler)
	}
	return append(routes, docs.Routes()...)
}

// accountRoutes are the ones that log a person in or need them logged in.
func accountRoutes(cfg auth.Config, provider auth.Provider, pool *pgxpool.Pool, log *slog.Logger) []servidor.Route {
	login := auth.New(cfg, provider, pool, log)
	routes := append(login.Routes(), application.New(pool, login.Protect, log).Routes()...)
	return append(routes, interview.New(pool, login.Protect, log).Routes()...)
}

// localOnly keeps a tunnel or a forwarded port from exposing the fake Discord, where anyone gets in.
func localOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		if !config.IsLocalHost(host) {
			problem.Write(w, http.StatusForbidden, problem.OriginRefused, "O Discord de mentira só atende em localhost ou 127.0.0.1.")
			return
		}
		next.ServeHTTP(w, r)
	})
}
