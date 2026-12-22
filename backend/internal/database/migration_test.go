package database_test

import (
	"database/sql"
	"errors"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
)

const (
	uniqueViolation = "23505"
	checkViolation  = "23514"
)

// migrationsAt opens an empty database migrated only up to version, to look at what a later migration does to data.
func migrationsAt(t *testing.T, version int64) (*goose.Provider, *sql.DB) {
	t.Helper()
	pool, err := pgxpool.New(t.Context(), databasetest.URL(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	db := stdlib.OpenDBFromPool(pool)
	t.Cleanup(func() { _ = db.Close() })
	provider, err := goose.NewProvider(goose.DialectPostgres, db, os.DirFS("migrations"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := provider.UpTo(t.Context(), version); err != nil {
		t.Fatal(err)
	}
	return provider, db
}

func run(t *testing.T, db *sql.DB, statement string) {
	t.Helper()
	if _, err := db.ExecContext(t.Context(), statement); err != nil {
		t.Fatal(err)
	}
}

func wantViolation(t *testing.T, db *sql.DB, code, statement string) {
	t.Helper()
	_, err := db.ExecContext(t.Context(), statement)
	var refused *pgconn.PgError
	if !errors.As(err, &refused) || refused.Code != code {
		t.Errorf("%s: got %v, want the PostgreSQL error %s", statement, err, code)
	}
}

const discordAccount = `INSERT INTO account (discord_id, username, display_name) VALUES ('101', 'maria', 'Maria Silva')`

// The people who already use the portal log in with Discord until APAI-11, so their rows must survive as they are.
func TestAccountFromDiscordStaysValidAfterTheEmailMigration(t *testing.T) {
	provider, db := migrationsAt(t, 3)
	run(t, db, discordAccount)

	if _, err := provider.UpTo(t.Context(), 4); err != nil {
		t.Fatal(err)
	}

	var untouched bool
	err := db.QueryRowContext(t.Context(), `SELECT discord_id = '101' AND username = 'maria' AND NOT owner
		AND email IS NULL AND password_hash IS NULL AND blocked_at IS NULL FROM account`).Scan(&untouched)
	if err != nil {
		t.Fatal(err)
	}
	if !untouched {
		t.Error("the Discord account changed")
	}
}

func TestThereIsOnlyOneOwner(t *testing.T) {
	_, db := migrationsAt(t, 4)
	run(t, db, `INSERT INTO account (email, password_hash, owner) VALUES ('ana@x.com', 'hash', true)`)

	wantViolation(t, db, uniqueViolation, `INSERT INTO account (email, password_hash, owner) VALUES ('bia@x.com', 'hash', true)`)
	run(t, db, `INSERT INTO account (email, password_hash) VALUES ('bia@x.com', 'hash'), ('caio@x.com', 'hash')`)
}

// A row without a way to log in would be an account nobody can ever reach.
func TestAccountNeedsDiscordOrEmailWithPassword(t *testing.T) {
	_, db := migrationsAt(t, 4)
	for _, statement := range []string{
		`INSERT INTO account (owner) VALUES (false)`,
		`INSERT INTO account (email) VALUES ('ana@x.com')`,
		`INSERT INTO account (password_hash) VALUES ('hash')`,
	} {
		wantViolation(t, db, checkViolation, statement)
	}
	run(t, db, `INSERT INTO account (email, password_hash) VALUES ('ana@x.com', 'hash')`)
	wantViolation(t, db, uniqueViolation, `INSERT INTO account (email, password_hash) VALUES ('ana@x.com', 'other')`)
}

func TestAnEmailHasOnePendingInvite(t *testing.T) {
	_, db := migrationsAt(t, 4)
	run(t, db, `INSERT INTO invite (email, token_hash, expires_at) VALUES ('ana@x.com', '\x01', now())`)

	wantViolation(t, db, uniqueViolation, `INSERT INTO invite (email, token_hash, expires_at) VALUES ('ana@x.com', '\x02', now())`)
	wantViolation(t, db, uniqueViolation, `INSERT INTO invite (email, token_hash, expires_at) VALUES ('bia@x.com', '\x01', now())`)
}

func TestUndoingTheEmailMigrationRestoresTheOldTables(t *testing.T) {
	provider, db := migrationsAt(t, 4)
	run(t, db, discordAccount)

	if _, err := provider.DownTo(t.Context(), 3); err != nil {
		t.Fatal(err)
	}

	var accounts, leftovers int
	err := db.QueryRowContext(t.Context(), `SELECT (SELECT count(*) FROM account),
		(SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
			AND (table_name = 'invite' OR column_name IN ('email', 'password_hash', 'owner', 'blocked_at')))`).Scan(&accounts, &leftovers)
	if err != nil {
		t.Fatal(err)
	}
	if accounts != 1 || leftovers != 0 {
		t.Errorf("%d accounts and %d new columns left, want 1 and 0", accounts, leftovers)
	}
	wantViolation(t, db, "23502", `INSERT INTO account (username, display_name) VALUES ('x', 'x')`)
}

// Undoing would mean deleting the people who have no Discord, and that is never done by a migration.
func TestUndoingTheEmailMigrationRefusesToDeletePeople(t *testing.T) {
	provider, db := migrationsAt(t, 4)
	run(t, db, `INSERT INTO account (email, password_hash) VALUES ('ana@x.com', 'hash')`)

	if _, err := provider.DownTo(t.Context(), 3); err == nil {
		t.Fatal("the migration was undone with an account that has no Discord")
	}
	var accounts int
	if err := db.QueryRowContext(t.Context(), `SELECT count(*) FROM account WHERE email = 'ana@x.com'`).Scan(&accounts); err != nil {
		t.Fatal(err)
	}
	if accounts != 1 {
		t.Error("the account is gone")
	}
}

// The count of wrong passwords gets its own table, so nobody who already has an account is touched by it, going or coming.
func TestLoginFailureMigrationLeavesAccountsAlone(t *testing.T) {
	provider, db := migrationsAt(t, 4)
	run(t, db, discordAccount)
	run(t, db, `INSERT INTO account (email, password_hash, owner) VALUES ('ana@x.com', 'hash', true)`)
	accounts := func() string {
		t.Helper()
		var all string
		err := db.QueryRowContext(t.Context(), `SELECT string_agg(account::text, ';' ORDER BY id) FROM account`).Scan(&all)
		if err != nil {
			t.Fatal(err)
		}
		return all
	}
	before := accounts()

	if _, err := provider.UpTo(t.Context(), 5); err != nil {
		t.Fatal(err)
	}
	// An email without an account is counted too, so the row is tied to no account.
	run(t, db, `INSERT INTO login_failure (email_hash, failed_at) VALUES ('\x01', now())`)
	if got := accounts(); got != before {
		t.Errorf("the accounts changed going up: %s", got)
	}

	if _, err := provider.DownTo(t.Context(), 4); err != nil {
		t.Fatal(err)
	}
	var left bool
	if err := db.QueryRowContext(t.Context(), `SELECT to_regclass('login_failure') IS NOT NULL`).Scan(&left); err != nil {
		t.Fatal(err)
	}
	if left {
		t.Error("the table is still there")
	}
	if got := accounts(); got != before {
		t.Errorf("the accounts changed going down: %s", got)
	}
}
