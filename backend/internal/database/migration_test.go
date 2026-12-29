package database_test

import (
	"database/sql"
	"errors"
	"fmt"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
)

const (
	uniqueViolation  = "23505"
	checkViolation   = "23514"
	notNullViolation = "23502"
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

// Migration 4 alone must not touch who came from Discord: only the removal of that login, in migration 6, does.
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
	wantViolation(t, db, notNullViolation, `INSERT INTO account (username, display_name) VALUES ('x', 'x')`)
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

// accountWithData creates an account with a session, an application with its stage, and an interview.
func accountWithData(t *testing.T, db *sql.DB, key, columns, values string) {
	t.Helper()
	run(t, db, `WITH person AS (
		INSERT INTO account (`+columns+`) VALUES (`+values+`) RETURNING id
	), logged AS (
		INSERT INTO session (account_id, token_hash, user_agent, expires_at)
		SELECT id, '`+key+`', 'Firefox', now() + interval '1 day' FROM person
	), applied AS (
		INSERT INTO application (account_id, idempotency_key, company, role, platform, search_text, sent_at, updated_at)
		SELECT id, 'k', 'Empresa', 'Dev', 'Gupy', 'empresa dev', now(), now() FROM person
		RETURNING id, account_id
	), staged AS (
		INSERT INTO application_stage (application_id, position, stage, entered_at)
		SELECT id, 1, 'enviada', now() FROM applied
	)
	INSERT INTO interview (account_id, application_id, idempotency_key, request_hash, title, starts_at, minutes, time_zone, cancelled, updated_at)
	SELECT account_id, id, 'k', '', 'Conversa', now(), 30, 'UTC', false, now() FROM applied`)
}

// everyRow writes down all the data, with the columns of the account that the Discord removal keeps.
func everyRow(t *testing.T, db *sql.DB) string {
	t.Helper()
	var all string
	for _, query := range []string{
		`SELECT id, email, password_hash, owner, blocked_at, created_at FROM account`,
		`SELECT * FROM session`,
		`SELECT * FROM application`,
		`SELECT * FROM application_stage`,
		`SELECT * FROM interview`,
		`SELECT * FROM invite`,
		`SELECT * FROM login_failure`,
	} {
		var rows string
		err := db.QueryRowContext(t.Context(), `SELECT coalesce(string_agg(r::text, ';' ORDER BY r::text), '') FROM (`+query+`) r`).Scan(&rows)
		if err != nil {
			t.Fatal(err)
		}
		all += query + ": " + rows + "\n"
	}
	return all
}

const discordOnly = `'101', 'maria', 'Maria Silva'`

// Nobody can reach a Discord account once that login is gone. Everyone who has email and password keeps everything.
func TestRemovingDiscordDeletesOnlyTheAccountsWithoutEmail(t *testing.T) {
	provider, db := migrationsAt(t, 5)
	accountWithData(t, db, "email", "email, password_hash, owner", "'ana@x.com', 'hash', true")
	accountWithData(t, db, "both", "discord_id, username, display_name, email, password_hash", "'102', 'bia', 'Bia', 'bia@x.com', 'hash'")
	run(t, db, `INSERT INTO invite (email, token_hash, expires_at) VALUES ('caio@x.com', '\x01', now() + interval '1 day')`)
	run(t, db, `INSERT INTO login_failure (email_hash, failed_at) VALUES ('\x02', now())`)
	kept := everyRow(t, db)
	accountWithData(t, db, "discord", "discord_id, username, display_name", discordOnly)
	if everyRow(t, db) == kept {
		t.Fatal("the Discord account has no data, so this proves nothing")
	}

	if _, err := provider.UpTo(t.Context(), 6); err != nil {
		t.Fatal(err)
	}

	if after := everyRow(t, db); after != kept {
		t.Errorf("got:\n%s\nwant:\n%s", after, kept)
	}
}

// The card only allows deleting accounts without email, so a half account stops the migration for a person to look.
func TestRemovingDiscordStopsAtAnEmailWithoutPassword(t *testing.T) {
	provider, db := migrationsAt(t, 5)
	accountWithData(t, db, "discord", "discord_id, username, display_name", discordOnly)
	accountWithData(t, db, "half", "discord_id, username, display_name, email", "'102', 'bia', 'Bia', 'bia@x.com'")
	everything := func() string {
		t.Helper()
		var accounts string
		if err := db.QueryRowContext(t.Context(), `SELECT string_agg(account::text, ';' ORDER BY id) FROM account`).Scan(&accounts); err != nil {
			t.Fatal(err)
		}
		return accounts + everyRow(t, db)
	}
	before := everything()

	if _, err := provider.UpTo(t.Context(), 6); err == nil {
		t.Fatal("the migration passed with an account that has no password")
	}

	if after := everything(); after != before {
		t.Errorf("the failed migration changed the data:\n%s\nwant:\n%s", after, before)
	}
	if version, err := provider.GetDBVersion(t.Context()); err != nil || version != 5 {
		t.Errorf("version %d (%v), want 5", version, err)
	}
}

func TestEveryAccountHasEmailAndPassword(t *testing.T) {
	_, db := migrationsAt(t, 6)

	for _, statement := range []string{
		`INSERT INTO account (owner) VALUES (false)`,
		`INSERT INTO account (email) VALUES ('ana@x.com')`,
		`INSERT INTO account (password_hash) VALUES ('hash')`,
	} {
		wantViolation(t, db, notNullViolation, statement)
	}
	run(t, db, `INSERT INTO account (email, password_hash) VALUES ('ana@x.com', 'hash')`)
}

func TestUndoingTheDiscordRemovalRestoresTheOldTables(t *testing.T) {
	provider, db := migrationsAt(t, 6)
	run(t, db, `INSERT INTO account (email, password_hash, owner) VALUES ('ana@x.com', 'hash', true)`)

	if _, err := provider.DownTo(t.Context(), 5); err != nil {
		t.Fatal(err)
	}

	run(t, db, discordAccount)
	wantViolation(t, db, uniqueViolation, discordAccount)
	wantViolation(t, db, checkViolation, `INSERT INTO account (owner) VALUES (false)`)
	var kept bool
	err := db.QueryRowContext(t.Context(), `SELECT owner AND password_hash = 'hash' AND discord_id IS NULL AND username IS NULL
		AND display_name IS NULL AND avatar IS NULL FROM account WHERE email = 'ana@x.com'`).Scan(&kept)
	if err != nil || !kept {
		t.Errorf("the email account did not stay as it was: %v", err)
	}
}

// The password link gets its own table and the emergency code its own column: nobody who has an account is
// touched by them, going or coming.
func TestPasswordResetMigrationGoesUpDownAndUpKeepingTheAccounts(t *testing.T) {
	provider, db := migrationsAt(t, 6)
	accountWithData(t, db, "owner", "email, password_hash, owner", "'ana@x.com', 'hash', true")
	accountWithData(t, db, "guest", "email, password_hash", "'bia@x.com', 'hash'")
	run(t, db, `INSERT INTO invite (email, token_hash, expires_at) VALUES ('caio@x.com', '\x01', now() + interval '1 day')`)
	before := everyRow(t, db)
	upTo7 := func() {
		t.Helper()
		if _, err := provider.UpTo(t.Context(), 7); err != nil {
			t.Fatal(err)
		}
		if after := everyRow(t, db); after != before {
			t.Errorf("the data changed going up:\n%s\nwant:\n%s", after, before)
		}
		var spent int
		if err := db.QueryRowContext(t.Context(), `SELECT count(*) FROM account WHERE emergency_code_used IS NOT NULL`).Scan(&spent); err != nil {
			t.Fatal(err)
		}
		if spent != 0 {
			t.Errorf("%d accounts start with a used code", spent)
		}
	}

	upTo7()
	const link = `INSERT INTO password_reset (account_id, token_hash, expires_at) SELECT id, '\x02', now() FROM account`
	run(t, db, link+` WHERE email = 'bia@x.com'`)
	// One link per account, and a code opens one account only.
	wantViolation(t, db, uniqueViolation, link+` WHERE email = 'bia@x.com'`)
	wantViolation(t, db, uniqueViolation, link+` WHERE email = 'ana@x.com'`)

	if _, err := provider.DownTo(t.Context(), 6); err != nil {
		t.Fatal(err)
	}
	var left int
	err := db.QueryRowContext(t.Context(), `SELECT (SELECT count(*) FROM information_schema.tables
			WHERE table_schema = 'public' AND table_name = 'password_reset')
		+ (SELECT count(*) FROM information_schema.columns
			WHERE table_schema = 'public' AND column_name = 'emergency_code_used')`).Scan(&left)
	if err != nil {
		t.Fatal(err)
	}
	if left != 0 {
		t.Errorf("%d new things are still there", left)
	}
	if after := everyRow(t, db); after != before {
		t.Errorf("the data changed going down:\n%s\nwant:\n%s", after, before)
	}

	upTo7()
	run(t, db, link+` WHERE email = 'bia@x.com'`)
	run(t, db, `DELETE FROM account WHERE email = 'bia@x.com'`)
	var links int
	if err := db.QueryRowContext(t.Context(), `SELECT count(*) FROM password_reset`).Scan(&links); err != nil {
		t.Fatal(err)
	}
	if links != 0 {
		t.Errorf("%d links outlived their account", links)
	}
}

// What each person looks for gets its own table: undoing it deletes the profiles and nothing else.
func TestProfileMigrationGoesUpDownAndUpKeepingTheAccounts(t *testing.T) {
	provider, db := migrationsAt(t, 7)
	accountWithData(t, db, "owner", "email, password_hash, owner", "'ana@x.com', 'hash', true")
	accountWithData(t, db, "guest", "email, password_hash", "'bia@x.com', 'hash'")
	before := everyRow(t, db)
	profiles := func() (total int) {
		t.Helper()
		if err := db.QueryRowContext(t.Context(), `SELECT count(*) FROM profile`).Scan(&total); err != nil {
			t.Fatal(err)
		}
		return total
	}
	const profile = `INSERT INTO profile SELECT id, '{sre}', '{}', '{pleno}', '{remoto}', false, '', '{8,18}', now() FROM account`

	for range 2 {
		if _, err := provider.UpTo(t.Context(), 8); err != nil {
			t.Fatal(err)
		}
		if total := profiles(); total != 0 {
			t.Errorf("%d profiles before anyone saved", total)
		}
		run(t, db, profile)
		if _, err := provider.DownTo(t.Context(), 7); err != nil {
			t.Fatal(err)
		}
		var left bool
		if err := db.QueryRowContext(t.Context(), `SELECT to_regclass('profile') IS NOT NULL`).Scan(&left); err != nil {
			t.Fatal(err)
		}
		if left {
			t.Error("the table is still there")
		}
		if after := everyRow(t, db); after != before {
			t.Errorf("the data changed:\n%s\nwant:\n%s", after, before)
		}
	}

	if _, err := provider.UpTo(t.Context(), 8); err != nil {
		t.Fatal(err)
	}
	run(t, db, profile)
	wantViolation(t, db, uniqueViolation, profile)
	run(t, db, `DELETE FROM account WHERE email = 'bia@x.com'`)
	if total := profiles(); total != 1 {
		t.Errorf("%d profiles left, want only the one of the account that stayed", total)
	}
}

// The database is the last guard if a rule of the API is ever lost.
func TestProfileRefusesValuesOutsideTheRules(t *testing.T) {
	_, db := migrationsAt(t, 8)
	run(t, db, `INSERT INTO account (email, password_hash) VALUES ('ana@x.com', 'hash')`)
	run(t, db, `INSERT INTO profile SELECT id, '{sre}', '{}', '{pleno}', '{remoto}', false, '', '{8,18}', now() FROM account`)
	for _, change := range []string{
		`roles = '{}'`,
		`roles = '{a,b,c,d,e,f}', custom_roles = '{g,h,i,j,k}'`,
		`levels = '{}'`,
		`levels = '{estagio}'`,
		`work_modes = '{}'`,
		`work_modes = '{remoto,lua}'`,
		`search_hours = '{}'`,
		`search_hours = '{8,12,18}'`,
		`search_hours = '{24}'`,
		`search_hours = '{-1}'`,
	} {
		wantViolation(t, db, checkViolation, `UPDATE profile SET `+change)
	}
	run(t, db, `UPDATE profile SET roles = '{}', custom_roles = '{g}', search_hours = '{0,23}'`)
}

// Jobs get their own tables: undoing them deletes the jobs with their marks, and nothing else.
func TestJobMigrationGoesUpDownAndUpKeepingTheAccounts(t *testing.T) {
	provider, db := migrationsAt(t, 8)
	accountWithData(t, db, "owner", "email, password_hash, owner", "'ana@x.com', 'hash', true")
	accountWithData(t, db, "guest", "email, password_hash", "'bia@x.com', 'hash'")
	before := everyRow(t, db)
	const job = `INSERT INTO job (external_id, source, title, company, url) VALUES ('gupy:1', 'Gupy', 'Dev', 'Acme', 'https://x.com')`
	const delivery = `INSERT INTO account_job (account_id, job_id) SELECT account.id, job.id FROM account CROSS JOIN job`

	for range 2 {
		if _, err := provider.UpTo(t.Context(), 9); err != nil {
			t.Fatal(err)
		}
		run(t, db, job)
		run(t, db, delivery)
		if _, err := provider.DownTo(t.Context(), 8); err != nil {
			t.Fatal(err)
		}
		var left bool
		err := db.QueryRowContext(t.Context(), `SELECT to_regclass('job') IS NOT NULL OR to_regclass('account_job') IS NOT NULL`).Scan(&left)
		if err != nil {
			t.Fatal(err)
		}
		if left {
			t.Error("a table is still there")
		}
		if after := everyRow(t, db); after != before {
			t.Errorf("the data changed:\n%s\nwant:\n%s", after, before)
		}
	}

	if _, err := provider.UpTo(t.Context(), 9); err != nil {
		t.Fatal(err)
	}
	run(t, db, job)
	run(t, db, delivery)
	wantViolation(t, db, uniqueViolation, job)
	wantViolation(t, db, uniqueViolation, delivery)
	run(t, db, `DELETE FROM account WHERE email = 'bia@x.com'`)
	var jobs, others, total int
	err := db.QueryRowContext(t.Context(), `SELECT (SELECT count(*) FROM job), count(*) FILTER (WHERE email = 'ana@x.com'), count(*)
		FROM account_job JOIN account ON account.id = account_id`).Scan(&jobs, &others, &total)
	if err != nil {
		t.Fatal(err)
	}
	if jobs != 1 || others != 1 || total != 1 {
		t.Errorf("%d jobs, %d marks of who stayed and %d in all, want 1 of each", jobs, others, total)
	}
}

func TestOriginAttemptMigrationGoesUpDownAndUpKeepingTheAccounts(t *testing.T) {
	provider, db := migrationsAt(t, 10)
	accountWithData(t, db, "owner", "email, password_hash, owner", "'ana@x.com', 'hash', true")
	before := everyRow(t, db)
	const attempt = `INSERT INTO origin_attempt (scope, origin_hash, created_at) VALUES ('%s', '\x00', now())`

	for range 2 {
		if _, err := provider.UpTo(t.Context(), 11); err != nil {
			t.Fatal(err)
		}
		for _, scope := range []string{"login", "convite", "senha"} {
			run(t, db, fmt.Sprintf(attempt, scope))
		}
		wantViolation(t, db, checkViolation, fmt.Sprintf(attempt, "outro"))
		if _, err := provider.DownTo(t.Context(), 10); err != nil {
			t.Fatal(err)
		}
		var left bool
		if err := db.QueryRowContext(t.Context(), `SELECT to_regclass('origin_attempt') IS NOT NULL`).Scan(&left); err != nil {
			t.Fatal(err)
		}
		if left {
			t.Error("the table is still there")
		}
		if after := everyRow(t, db); after != before {
			t.Errorf("the data changed:\n%s\nwant:\n%s", after, before)
		}
	}
}

// Jobs come from outside, and the database is the last guard on what the portal will show and open.
func TestJobRefusesValuesOutsideTheRules(t *testing.T) {
	_, db := migrationsAt(t, 9)
	run(t, db, `INSERT INTO account (email, password_hash) VALUES ('ana@x.com', 'hash')`)
	run(t, db, `INSERT INTO job (external_id, source, title, company, url) VALUES ('gupy:1', 'Gupy', 'Dev', 'Acme', 'https://x.com')`)
	run(t, db, `INSERT INTO account_job (account_id, job_id) SELECT account.id, job.id FROM account CROSS JOIN job`)
	for _, change := range []string{
		`job SET url = 'javascript:alert(1)'`,
		`job SET url = 'data:text/html,https://x.com'`,
		`job SET url = ' https://x.com'`,
		`job SET url = '//x.com'`,
		`job SET url = ''`,
		`job SET level = 'estagio'`,
		`job SET level = ''`,
		`job SET work_mode = 'lua'`,
		`account_job SET rating = 0`,
		`account_job SET rating = 11`,
	} {
		wantViolation(t, db, checkViolation, `UPDATE `+change)
	}
	run(t, db, `UPDATE job SET url = 'HTTP://x.com', level = 'pleno', work_mode = 'remoto'`)
	run(t, db, `UPDATE account_job SET rating = 10`)
}

// An application gains the copy of a job, and the ones that already exist stay as they are, going and coming.
func TestApplicationJobMigrationGoesUpDownAndUpKeepingEverything(t *testing.T) {
	provider, db := migrationsAt(t, 9)
	accountWithData(t, db, "owner", "email, password_hash, owner", "'ana@x.com', 'hash', true")
	accountWithData(t, db, "guest", "email, password_hash", "'bia@x.com', 'hash'")
	run(t, db, `INSERT INTO job (external_id, source, title, company, url) VALUES ('w:1', 'Workable', 'Dev', 'Acme', 'https://x.com')`)
	// What migration 9 already had, whatever columns come later.
	old := func(where string) string {
		t.Helper()
		var all string
		err := db.QueryRowContext(t.Context(), `SELECT
			(SELECT string_agg(r::text, ';' ORDER BY r::text) FROM (SELECT id, account_id, idempotency_key, company, role, platform, notes,
				archived, search_text, sent_at, updated_at FROM application `+where+`) r)
			|| (SELECT string_agg(r::text, ';' ORDER BY r::text) FROM application_stage r WHERE application_id IN (SELECT id FROM application `+where+`))
			|| (SELECT string_agg(r::text, ';' ORDER BY r::text) FROM interview r)
			|| (SELECT string_agg(r::text, ';' ORDER BY r::text) FROM job r)`).Scan(&all)
		if err != nil {
			t.Fatal(err)
		}
		return all
	}
	const byHand = `WHERE idempotency_key = 'k'`
	before := old(byHand)
	const apply = `WITH applied AS (
			INSERT INTO application (account_id, idempotency_key, company, role, platform, search_text, sent_at, updated_at, job_id, job_url)
			SELECT account.id, 'vaga: ' || job.id, 'Acme', 'Dev', 'Workable', '', now(), now(), job.id, 'https://x.com'
			FROM account CROSS JOIN job RETURNING id
		) INSERT INTO application_stage SELECT id, 1, 'entrevista', now() FROM applied`

	for round := range 2 {
		if _, err := provider.UpTo(t.Context(), 10); err != nil {
			t.Fatal(err)
		}
		if after := old(byHand); after != before {
			t.Errorf("the data changed going up:\n%s\nwant:\n%s", after, before)
		}
		// Works in the second round too: undoing frees the jobs that were already applied to.
		run(t, db, apply)
		wantViolation(t, db, uniqueViolation, `INSERT INTO application (account_id, idempotency_key, company, role, platform, search_text, sent_at, updated_at, job_id)
			SELECT account.id, 'other', 'Acme', 'Dev', 'Workable', '', now(), now(), job.id FROM account CROSS JOIN job`)
		wantViolation(t, db, checkViolation, `UPDATE application_stage SET stage = 'outra'`)

		if _, err := provider.DownTo(t.Context(), 9); err != nil {
			t.Fatal(err)
		}
		if after := old(byHand); after != before {
			t.Errorf("the data changed going down:\n%s\nwant:\n%s", after, before)
		}
		var kept, columns int
		err := db.QueryRowContext(t.Context(), `SELECT (SELECT count(*) FROM application JOIN application_stage ON application_id = id
				WHERE platform = 'Workable' AND stage = 'entrevista'),
			(SELECT count(*) FROM information_schema.columns WHERE table_name = 'application' AND column_name LIKE 'job%')`).Scan(&kept, &columns)
		if err != nil {
			t.Fatal(err)
		}
		if want := 2 * (round + 1); kept != want || columns != 0 {
			t.Errorf("%d applications to jobs and %d new columns left, want %d and 0", kept, columns, want)
		}
		// The rules of before are back for whatever is written now.
		wantViolation(t, db, checkViolation, `UPDATE application SET platform = 'Outra' `+byHand)
		wantViolation(t, db, checkViolation, `UPDATE application_stage SET stage = 'entrevista' WHERE stage = 'enviada'`)
	}

	if _, err := provider.UpTo(t.Context(), 10); err != nil {
		t.Fatal(err)
	}
	run(t, db, apply)
	run(t, db, `DELETE FROM job`)
	var total, linked int
	if err := db.QueryRowContext(t.Context(), `SELECT count(*), count(job_id) FROM application`).Scan(&total, &linked); err != nil {
		t.Fatal(err)
	}
	if total != 8 || linked != 0 {
		t.Errorf("%d applications and %d still linked after the job left, want 8 and 0", total, linked)
	}
}
