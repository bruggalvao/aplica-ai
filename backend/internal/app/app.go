// Package app wires the API together from its configuration.
package app

import (
	"log/slog"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/internal/application"
	"github.com/lucasmarujo/FastApply/backend/internal/auth"
	"github.com/lucasmarujo/FastApply/backend/internal/config"
	"github.com/lucasmarujo/FastApply/backend/internal/docs"
	"github.com/lucasmarujo/FastApply/backend/internal/interview"
	"github.com/lucasmarujo/FastApply/backend/internal/job"
	"github.com/lucasmarujo/FastApply/backend/internal/profile"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

func Routes(cfg config.Config, pool *pgxpool.Pool, log *slog.Logger) []servidor.Route {
	login := auth.New(auth.Config{
		PublicURL:         cfg.PublicURL,
		PortalURL:         cfg.PortalURL,
		Proxies:           cfg.Proxies,
		OwnerEmail:        cfg.OwnerEmail,
		OwnerCode:         cfg.OwnerCode,
		OwnerPasswordCode: cfg.OwnerPasswordCode,
	}, pool, log)
	routes := append(login.Routes(), application.New(pool, login.Protect, log).Routes()...)
	routes = append(routes, interview.New(pool, login.Protect, log).Routes()...)
	routes = append(routes, profile.New(pool, login.Protect, log).Routes()...)
	routes = append(routes, job.New(pool, login.Protect, log).Routes()...)
	return append(routes, docs.Routes()...)
}
