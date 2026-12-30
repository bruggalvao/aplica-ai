package database_test

import (
	"context"
	"errors"
	"net"
	"strings"
	"sync/atomic"
	"syscall"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/lucasmarujo/FastApply/backend/internal/database"
	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
)

func tables(t *testing.T, pool *pgxpool.Pool) (count int) {
	t.Helper()
	err := pool.QueryRow(t.Context(), `SELECT count(*) FROM pg_tables WHERE schemaname = 'public'`).Scan(&count)
	if err != nil {
		t.Fatal(err)
	}
	return count
}

func connect(t *testing.T, url string) *pgxpool.Pool {
	t.Helper()
	pool, err := database.Connect(t.Context(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

// goose creates its own table even when it is only asked what is pending: looking must not change anything.
func TestLookingAtAnEmptyDatabaseChangesNothing(t *testing.T) {
	url := databasetest.URL(t)
	pool := connect(t, url)

	pending, err := database.Pending(t.Context(), pool)
	if err != nil {
		t.Fatal(err)
	}
	if len(pending) == 0 || pending[0] != "00001_account_and_session.sql" {
		t.Errorf("got %v, want every migration, in order", pending)
	}
	if _, err := database.OpenMigrated(t.Context(), url); !errors.Is(err, database.ErrPending) {
		t.Errorf("got %v, want ErrPending", err)
	}
	if n := tables(t, pool); n != 0 {
		t.Errorf("%d tables were created", n)
	}
}

func TestADatabaseMissingOnlyTheLastMigrationIsRefusedAndNotChanged(t *testing.T) {
	url := databasetest.URL(t)
	pool := connect(t, url)
	if err := database.Migrate(t.Context(), pool); err != nil {
		t.Fatal(err)
	}
	const last = `(SELECT max(version_id) FROM goose_db_version)`
	if _, err := pool.Exec(t.Context(), `DELETE FROM goose_db_version WHERE version_id = `+last); err != nil {
		t.Fatal(err)
	}

	pending, err := database.Pending(t.Context(), pool)
	if err != nil {
		t.Fatal(err)
	}
	if len(pending) != 1 {
		t.Fatalf("got %v, want only the last migration", pending)
	}
	if _, err := database.OpenMigrated(t.Context(), url); !errors.Is(err, database.ErrPending) || !strings.Contains(err.Error(), pending[0]) {
		t.Errorf("got %v, want ErrPending with the name of the missing migration", err)
	}
	if again, err := database.Pending(t.Context(), pool); err != nil || len(again) != 1 {
		t.Errorf("got %v and %v: the check applied something", again, err)
	}
}

// After a rollback, the previous app version meets a database with a migration it does not know. It must open.
func TestAnOlderAppOpensANewerDatabase(t *testing.T) {
	url := databasetest.URL(t)
	pool := connect(t, url)
	if err := database.Migrate(t.Context(), pool); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(t.Context(), `INSERT INTO goose_db_version (version_id, is_applied) VALUES (99999, true)`); err != nil {
		t.Fatal(err)
	}

	opened, err := database.OpenMigrated(t.Context(), url)
	if err != nil {
		t.Fatal(err)
	}
	opened.Close()
}

// The connection can fall between connecting and migrating, and that error also carries the user and the host.
func TestAConnectionThatFallsLaterAlsoHidesTheAddress(t *testing.T) {
	pool, err := pgxpool.New(t.Context(), "postgres://secret-user:secret-password@127.0.0.1:1/secret-name")
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := database.Pending(t.Context(), pool); !errors.Is(err, database.ErrUnreachable) || strings.Contains(err.Error(), "secret") {
		t.Errorf("Pending: got %v, want only ErrUnreachable", err)
	}
	if err := database.Migrate(t.Context(), pool); !errors.Is(err, database.ErrUnreachable) || strings.Contains(err.Error(), "secret") {
		t.Errorf("Migrate: got %v, want only ErrUnreachable", err)
	}
}

// droppable is a connection whose network can be cut after it is open.
type droppable struct {
	net.Conn
	cut *atomic.Bool
}

func (c droppable) Read(b []byte) (int, error) {
	if c.cut.Load() {
		return 0, &net.OpError{Op: "read", Net: "tcp", Source: c.LocalAddr(), Addr: c.RemoteAddr(), Err: syscall.ECONNRESET}
	}
	return c.Conn.Read(b)
}

// A connection cut in the middle of a question brings the network addresses of both sides.
func TestAConnectionCutHalfwayHidesTheNetworkAddresses(t *testing.T) {
	cfg, err := pgxpool.ParseConfig(databasetest.URL(t))
	if err != nil {
		t.Fatal(err)
	}
	var cut atomic.Bool
	cfg.ConnConfig.DialFunc = func(ctx context.Context, network, address string) (net.Conn, error) {
		conn, err := (&net.Dialer{}).DialContext(ctx, network, address)
		return droppable{conn, &cut}, err
	}
	for name, use := range map[string]func(*pgxpool.Pool) error{
		"Pending": func(pool *pgxpool.Pool) error { _, err := database.Pending(t.Context(), pool); return err },
		"Migrate": func(pool *pgxpool.Pool) error { return database.Migrate(t.Context(), pool) },
	} {
		cut.Store(false)
		pool, err := pgxpool.NewWithConfig(t.Context(), cfg.Copy())
		if err != nil {
			t.Fatal(err)
		}
		if err := pool.Ping(t.Context()); err != nil {
			t.Fatal(err)
		}
		cut.Store(true)
		if err := use(pool); !errors.Is(err, database.ErrUnreachable) || strings.Contains(err.Error(), cfg.ConnConfig.Host) {
			t.Errorf("%s: got %v, want only ErrUnreachable", name, err)
		}
		pool.Close()
	}
}
