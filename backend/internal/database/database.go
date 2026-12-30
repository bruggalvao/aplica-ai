package database

import (
	"context"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"net"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"github.com/pressly/goose/v3/lock"
)

const connectTimeout = 5 * time.Second

// The pgx error carries the host, user and database name, so it is never passed on.
var ErrUnreachable = errors.New("não foi possível conectar ao banco: confira se ele está no ar e a variável BANCO_URL")

//go:embed migrations/*.sql
var migrationFiles embed.FS

// ErrPending means the database is behind this version of the API.
var ErrPending = errors.New("falta aplicar migrações no banco: rode cmd/migrar pela conexão direta antes de publicar")

// Open connects and applies the pending migrations. Only for development and tests: see OpenMigrated.
func Open(ctx context.Context, url string) (*pgxpool.Pool, error) {
	return open(ctx, url, func(pool *pgxpool.Pool) error {
		if err := Migrate(ctx, pool); err != nil {
			return fmt.Errorf("aplicar as migrações: %w", err)
		}
		return nil
	})
}

// OpenMigrated connects and refuses a database with pending migrations, without changing it.
func OpenMigrated(ctx context.Context, url string) (*pgxpool.Pool, error) {
	return open(ctx, url, func(pool *pgxpool.Pool) error {
		pending, err := Pending(ctx, pool)
		if err != nil {
			return fmt.Errorf("conferir as migrações: %w", err)
		}
		if len(pending) > 0 {
			return fmt.Errorf("%w (%s)", ErrPending, strings.Join(pending, ", "))
		}
		return nil
	})
}

func open(ctx context.Context, url string, prepare func(*pgxpool.Pool) error) (*pgxpool.Pool, error) {
	pool, err := Connect(ctx, url)
	if err != nil {
		return nil, err
	}
	if err := prepare(pool); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

// Connect only connects: it does not look at the migrations.
func Connect(ctx context.Context, url string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, ErrUnreachable
	}
	cfg.ConnConfig.ConnectTimeout = connectTimeout
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, ErrUnreachable
	}
	pingCtx, cancel := context.WithTimeout(ctx, connectTimeout)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, ErrUnreachable
	}
	return pool, nil
}

// Migrate holds a session lock, so it needs the direct connection to the database.
func Migrate(ctx context.Context, pool *pgxpool.Pool) error {
	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return err
	}
	return hideAddress(withGoose(pool, func(provider *goose.Provider) error {
		_, err := provider.Up(ctx)
		return err
	}, goose.WithSessionLocker(locker)))
}

// Pending lists the files not applied yet, in order. It takes no lock, so it also works on a shared connection.
func Pending(ctx context.Context, pool *pgxpool.Pool) (pending []string, err error) {
	// goose creates its table when it is asked about a database that has none.
	var started bool
	if err := pool.QueryRow(ctx, `SELECT to_regclass($1) IS NOT NULL`, goose.DefaultTablename).Scan(&started); err != nil {
		return nil, hideAddress(err)
	}
	err = withGoose(pool, func(provider *goose.Provider) error {
		if !started {
			for _, source := range provider.ListSources() {
				pending = append(pending, path.Base(source.Path))
			}
			return nil
		}
		status, err := provider.Status(ctx)
		for _, migration := range status {
			if migration.State == goose.StatePending {
				pending = append(pending, path.Base(migration.Source.Path))
			}
		}
		return err
	})
	return pending, hideAddress(err)
}

// hideAddress covers a connection that falls after Connect: its error carries the user and the host, or the addresses of both sides.
func hideAddress(err error) error {
	var refused *pgconn.ConnectError
	var dropped *net.OpError
	if errors.As(err, &refused) || errors.As(err, &dropped) {
		return ErrUnreachable
	}
	return err
}

func withGoose(pool *pgxpool.Pool, use func(*goose.Provider) error, options ...goose.ProviderOption) (err error) {
	files, err := fs.Sub(migrationFiles, "migrations")
	if err != nil {
		return err
	}
	db := stdlib.OpenDBFromPool(pool)
	defer func() { err = errors.Join(err, db.Close()) }()
	provider, err := goose.NewProvider(goose.DialectPostgres, db, files, options...)
	if err != nil {
		return err
	}
	return use(provider)
}
