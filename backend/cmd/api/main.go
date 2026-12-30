package main

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"os"
	"os/signal"
	"syscall"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"

	"github.com/lucasmarujo/FastApply/backend/internal/app"
	"github.com/lucasmarujo/FastApply/backend/internal/config"
	"github.com/lucasmarujo/FastApply/backend/internal/database"
	"github.com/lucasmarujo/FastApply/backend/internal/servidor"
)

func main() {
	registro := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := executar(); err != nil {
		registro.Error("a API parou", "erro", err.Error())
		os.Exit(1)
	}
}

func executar() error {
	if err := godotenv.Load(); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return errors.New("o arquivo .env não pôde ser lido: confira o formato e a permissão")
	}
	cfg, err := config.Carregar(os.LookupEnv)
	if err != nil {
		return err
	}
	registro := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: cfg.NivelLog}))

	ctx, parar := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer parar()
	context.AfterFunc(ctx, parar)

	pool, err := openDatabase(ctx, cfg)
	if err != nil {
		return err
	}
	defer pool.Close()

	ouvinte, err := new(net.ListenConfig).Listen(ctx, "tcp", cfg.Endereco)
	if err != nil {
		return fmt.Errorf("abrir a porta: %w", err)
	}
	return servidor.Executar(ctx, servidor.Novo(registro, app.Routes(cfg, pool, registro)...), ouvinte, registro)
}

func openDatabase(ctx context.Context, cfg config.Config) (*pgxpool.Pool, error) {
	if cfg.Production {
		return database.OpenMigrated(ctx, cfg.DatabaseURL)
	}
	return database.Open(ctx, cfg.DatabaseURL)
}
