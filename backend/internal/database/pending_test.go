package database_test

import (
	"errors"
	"strings"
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
		t.Errorf("got %v, want only the last migration", pending)
	}
	if _, err := database.OpenMigrated(t.Context(), url); !errors.Is(err, database.ErrPending) {
		t.Errorf("got %v, want ErrPending", err)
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
