package auth_test

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	deletePath       = "/v1/account/delete"
	tooManyPasswords = "Foram muitas tentativas. Espere 15 minutos para tentar de novo."
)

func (b *browser) deleteAccount(password string, headers ...string) *http.Response {
	b.t.Helper()
	response := b.send(http.MethodPost, deletePath, object(b.t, map[string]any{"senha": password}), headers...)
	if got := response.Header.Get("Cache-Control"); got != "no-store" {
		b.t.Errorf("Cache-Control = %q, want no-store", got)
	}
	return response
}

func (b *browser) mustDelete() {
	b.t.Helper()
	if response := b.deleteAccount(goodSecret); response.StatusCode != http.StatusNoContent {
		b.t.Fatalf("deleting the account answered %d", response.StatusCode)
	}
}

func (b *browser) wantLoggedOut() {
	b.t.Helper()
	wantProblem(b.t, b.do(http.MethodGet, accountPath), http.StatusUnauthorized, "sem_sessao")
}

// through is the same browser, cookies and address included, talking to another instance of the API.
func (b *browser) through(other *testAPI) *browser {
	return &browser{b.t, other, b.client, b.address}
}

func wantWrongPassword(t *testing.T, response *http.Response) {
	t.Helper()
	if got := wrongFields(t, response); len(got) != 1 || got["senha"] != "Senha incorreta." {
		t.Errorf("wrong fields %v", got)
	}
}

func (a *testAPI) list(t *testing.T, query string) []string {
	t.Helper()
	rows, err := a.pool.Query(t.Context(), query)
	if err != nil {
		t.Fatal(err)
	}
	found, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	return found
}

// everyRow is the whole database, by table. The names come from the database, so a new table cannot be forgotten.
func (a *testAPI) everyRow(t *testing.T) map[string][]string {
	t.Helper()
	tables := a.list(t, `SELECT tablename::text FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'goose_db_version'`)
	rows := map[string][]string{}
	for _, table := range tables {
		name := pgx.Identifier{table}.Sanitize()
		rows[table] = a.list(t, `SELECT to_jsonb(r)::text FROM `+name+` r ORDER BY 1`)
	}
	return rows
}

func wantSameRows(t *testing.T, before, after map[string][]string) {
	t.Helper()
	for table, rows := range before {
		if !slices.Equal(rows, after[table]) {
			t.Errorf("%s changed:\n%v\nbecame\n%v", table, rows, after[table])
		}
	}
}

func (a *testAPI) failuresOf(t *testing.T, email string) int {
	t.Helper()
	hash := sha256.Sum256([]byte(email))
	return a.count(t, `login_failure WHERE email_hash = '\x`+hex.EncodeToString(hash[:])+`'`)
}

// fill gives the account a row in every table that can hold something of a person.
func (a *testAPI) fill(t *testing.T, email string) {
	t.Helper()
	id := a.accountID(t, email)
	a.exec(t, `INSERT INTO profile VALUES ($1, '{}', '{Pessoa de teste}', '{pleno}', '{remoto}', false, '', '{8}', now())`, id)
	a.exec(t, `INSERT INTO password_reset VALUES ($1, sha256($2), now() + interval '1 hour')`, id, []byte(email))
	a.exec(t, `INSERT INTO job (external_id, source, title, company, url)
		SELECT 'vaga-' || n, 'teste', 'Vaga', 'Empresa', 'https://vaga.test' FROM generate_series(1, 2) n
		ON CONFLICT DO NOTHING`)
	a.exec(t, `INSERT INTO account_job (account_id, job_id, favorite, discarded_at, rating)
		SELECT $1, id, external_id = 'vaga-1', CASE external_id WHEN 'vaga-2' THEN now() END, 7 FROM job`, id)
	a.exec(t, `WITH sent AS (
			INSERT INTO application (account_id, idempotency_key, company, role, platform, search_text, sent_at, updated_at)
			VALUES ($1, 'chave', 'Empresa', 'Cargo', 'Gupy', '', now(), now()) RETURNING id
		), staged AS (
			INSERT INTO application_stage SELECT id, 0, 'enviada', now() FROM sent
		)
		INSERT INTO interview (account_id, application_id, idempotency_key, request_hash, title, starts_at, minutes, time_zone, updated_at)
		SELECT $1, id, 'chave', '\x00', 'Conversa', now(), 30, 'America/Sao_Paulo', now() FROM sent`, id)
	a.invite(t, email, "another-invite-of-"+email, time.Hour)
	a.failedAt(t, email, 2, time.Minute)
}

// P10: nothing of the person stays, in any table, and nothing of anybody else changes.
func TestDeletingTheAccountErasesEverythingOfThePersonAndNothingElse(t *testing.T) {
	api := newAPI(t)
	bia := api.guestBrowser(t, "bia@x.com")
	api.fill(t, "bia@x.com")
	api.exec(t, `INSERT INTO origin_attempt (scope, origin_hash, created_at) VALUES ('login', 'some network', now())`)
	before := api.everyRow(t)

	ana := api.guestBrowser(t, blockedAna)
	phone := api.browser(t)
	phone.login(blockedAna)
	id := api.accountID(t, blockedAna)
	api.fill(t, blockedAna)
	for table, rows := range api.everyRow(t) {
		// The job belongs to everybody. An attempt of an origin belongs to nobody: it knows only the network, and
		// TestOriginAttemptsKeepNeitherThePersonNorTheOpenAddress keeps it that way.
		if table != "job" && table != "origin_attempt" && len(rows) <= len(before[table]) {
			t.Errorf("%s has nothing of the person: teach fill about it, and make sure that deleting erases it", table)
		}
	}

	ana.mustDelete()

	after := api.everyRow(t)
	wantSameRows(t, before, after)
	hash := sha256.Sum256([]byte(blockedAna))
	everything := fmt.Sprint(after)
	for _, trace := range []string{id, blockedAna, hex.EncodeToString(hash[:])} {
		if strings.Contains(everything, trace) {
			t.Errorf("%q is still in the database", trace)
		}
	}
	if ana.cookie("fa_sessao") != "" {
		t.Error("the session cookie stayed in the browser")
	}
	ana.wantLoggedOut()
	phone.wantLoggedOut()
	bia.wantStatus(http.StatusOK, http.MethodGet, accountPath)
}

// The deletion trusts the cascade, so a table without it would keep data of who left, or stop the deletion.
func TestEveryTableOfAnAccountGoesWithIt(t *testing.T) {
	api := newAPI(t)
	const owned = `SELECT c.oid::regclass::text FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
		WHERE c.relkind IN ('r', 'p') AND c.relnamespace = 'public'::regnamespace AND a.attname = 'account_id' AND NOT a.attisdropped`
	if tables := api.list(t, owned); !slices.Contains(tables, "account_job") {
		t.Fatalf("the search for the tables of an account found only %v", tables)
	}
	missing := api.list(t, owned+` AND NOT EXISTS (SELECT FROM pg_constraint f
		WHERE f.conrelid = c.oid AND f.contype = 'f' AND f.confrelid = 'account'::regclass
			AND f.conkey = ARRAY[a.attnum] AND f.confdeltype = 'c')`)
	if len(missing) != 0 {
		t.Errorf("without ON DELETE CASCADE to account: %v", missing)
	}
}

// A session left open must not be enough to erase the account, and a typo must not end the session.
func TestOnlyTheCurrentPasswordDeletesTheAccount(t *testing.T) {
	bodies := map[string]struct {
		body    string
		status  int
		message string
		counted int
	}{
		"wrong":        {`{"senha": "` + wrongSecret + `"}`, 422, "Senha incorreta.", 1},
		"with a space": {`{"senha": " ` + goodSecret + `"}`, 422, "Senha incorreta.", 1},
		"empty":        {`{"senha": ""}`, 422, "Escreva a sua senha.", 0},
		"missing":      {`{}`, 422, "Escreva a sua senha.", 0},
		"other type":   {`{"senha": 12345678}`, 422, "Escreva a sua senha.", 0},
		"not JSON":     {`senha`, 400, "", 0},
		"too big":      {`{"senha": "` + strings.Repeat("a", 129<<10) + `"}`, 413, "", 0},
	}
	api := newAPI(t)
	ana := api.guestBrowser(t, blockedAna)
	api.fill(t, blockedAna)
	for name, c := range bodies {
		t.Run(name, func(t *testing.T) {
			api.exec(t, `DELETE FROM login_failure`)
			before := api.everyRow(t)

			response := ana.send(http.MethodPost, deletePath, c.body)

			if response.StatusCode != c.status {
				t.Fatalf("got %d, want %d", response.StatusCode, c.status)
			}
			if c.message != "" {
				if got := wrongFields(t, response); len(got) != 1 || got["senha"] != c.message {
					t.Errorf("wrong fields %v, want %q", got, c.message)
				}
			}
			if counted := api.failuresOf(t, blockedAna); counted != c.counted {
				t.Errorf("%d wrong passwords counted, want %d", counted, c.counted)
			}
			delete(before, "login_failure")
			wantSameRows(t, before, api.everyRow(t))
			ana.wantStatus(http.StatusOK, http.MethodGet, accountPath)
		})
	}
}

// A separate limit would give ten more guesses to who found a session open.
func TestDeletingAndLoggingInShareTheLimit(t *testing.T) {
	api := newAPI(t)
	ana := api.guestBrowser(t, blockedAna)
	other := api.secondInstance(t)
	for range 3 {
		wantWrongPassword(t, ana.deleteAccount(wrongSecret))
		wantWrongPassword(t, ana.through(other).deleteAccount(wrongSecret))
	}
	api.browser(t).wrongPasswords(blockedAna, 4)

	for name, response := range map[string]*http.Response{
		"deleting":                     ana.deleteAccount(goodSecret),
		"deleting on another instance": ana.through(other).deleteAccount(goodSecret),
		"logging in":                   api.browser(t).enter(blockedAna, goodSecret),
	} {
		t.Run(name, func(t *testing.T) {
			wantRefusal(t, response, http.StatusTooManyRequests, "muitas_tentativas", tooManyPasswords)
		})
	}
	ana.wantStatus(http.StatusOK, http.MethodGet, accountPath)
}

func TestManyDeletionsAtOnceGetAtMostTenPasswordChecks(t *testing.T) {
	const requests = 20
	api := newAPI(t)
	ana := api.guestBrowser(t, blockedAna)
	var calculations atomic.Int32
	countVerifications(api, &calculations)
	statuses := make(chan int, requests)
	for range requests {
		go func() {
			response := ana.deleteAccount(wrongSecret)
			for response.Header.Get("Retry-After") == "1" {
				time.Sleep(20 * time.Millisecond)
				response = ana.deleteAccount(wrongSecret)
			}
			statuses <- response.StatusCode
		}()
	}
	got := map[int]int{}
	for range requests {
		got[receive(t, statuses)]++
	}
	if want := map[int]int{422: 10, 429: 10}; !maps.Equal(got, want) {
		t.Errorf("answers %v, want %v", got, want)
	}
	if checked := calculations.Load(); checked != 10 {
		t.Errorf("%d passwords checked, want 10", checked)
	}
}

// holdVerify stops every password check after it is done, until free.
func holdVerify(t *testing.T, api *testAPI) (verified <-chan struct{}, free func()) {
	t.Helper()
	done, resume := make(chan struct{}, 32), make(chan struct{})
	free = sync.OnceFunc(func() { close(resume) })
	t.Cleanup(free)
	api.login.WrapVerify(func(verify func(string, string) (bool, error)) func(string, string) (bool, error) {
		return func(stored, password string) (bool, error) {
			matches, err := verify(stored, password)
			done <- struct{}{}
			<-resume
			return matches, err
		}
	})
	return done, free
}

func TestBusyDeletionCountsNothing(t *testing.T) {
	api := newAPI(t)
	ana := api.guestBrowser(t, blockedAna)
	verified, free := holdVerify(t, api)
	answers := make(chan int, hashingCeiling)
	for range hashingCeiling {
		b := api.browser(t)
		go func() { answers <- b.enter("ninguem@x.com", wrongSecret).StatusCode }()
	}
	for range hashingCeiling {
		receive(t, verified)
	}

	response := ana.deleteAccount(goodSecret)
	if response.Header.Get("Retry-After") != "1" {
		t.Errorf("Retry-After = %q, want 1", response.Header.Get("Retry-After"))
	}
	wantBusy(t, response)
	if counted := api.failuresOf(t, blockedAna); counted != 0 {
		t.Errorf("a busy answer counted %d wrong passwords", counted)
	}

	free()
	for range hashingCeiling {
		receive(t, answers)
	}
}

// P11: without the owner nobody could invite or unblock anyone.
func TestOwnerCannotDeleteTheirAccount(t *testing.T) {
	api := newAPI(t, withOwner)
	owner := api.ownerBrowser(t)
	before := api.everyRow(t)

	// The body is not even read.
	for _, body := range []string{object(t, map[string]any{"senha": goodSecret}), "senha"} {
		response := owner.send(http.MethodPost, deletePath, body)
		wantRefusal(t, response, http.StatusConflict, "conflito", "A conta do dono não pode ser excluída.")
	}

	wantSameRows(t, before, api.everyRow(t))
	owner.wantStatus(http.StatusOK, http.MethodGet, accountPath)
}

func TestOnlyWhoIsLoggedInDeletesTheirAccount(t *testing.T) {
	api, owner, ana, id := ownerAndGuest(t)
	wantProblem(t, api.browser(t).deleteAccount(goodSecret), http.StatusUnauthorized, "sem_sessao")
	wantProblem(t, ana.deleteAccount(goodSecret, "Origin", "https://evil.test"), http.StatusForbidden, "origem_recusada")
	owner.mustBlock(id)
	wantProblem(t, ana.deleteAccount(goodSecret), http.StatusUnauthorized, "sem_sessao")
	if api.count(t, "account") != 2 || api.count(t, "login_failure") != 0 {
		t.Error("a refused request deleted an account or counted a password")
	}

	bia := api.guestBrowser(t, "bia@x.com")
	bia.mustDelete()
	wantProblem(t, bia.deleteAccount(goodSecret), http.StatusUnauthorized, "sem_sessao")
}

func TestWhoDeletedComesBackOnlyWithANewInviteAndFromZero(t *testing.T) {
	api := newAPI(t)
	ana := api.guestBrowser(t, blockedAna)
	api.fill(t, blockedAna)
	ana.mustDelete()

	wantProblem(t, api.browser(t).enter(blockedAna, goodSecret), http.StatusUnauthorized, "credenciais_invalidas")
	for _, old := range []string{"invite-of-" + blockedAna, "another-invite-of-" + blockedAna} {
		if status := api.linkStatus(t, old); status != http.StatusGone {
			t.Errorf("an old invite answered %d", status)
		}
	}

	api.invite(t, blockedAna, inviteToken, time.Hour)
	api.browser(t).mustCreate(inviteToken, newSecret)
	api.wantPassword(t, blockedAna, newSecret, goodSecret)
	for _, table := range []string{"profile", "account_job", "application", "interview", "password_reset"} {
		if rows := api.count(t, table); rows != 0 {
			t.Errorf("the new account started with %d rows in %s", rows, table)
		}
	}
}

// Changing the password is how a person takes the account back: who knew the old one must not erase it.
func TestPasswordChangedDuringTheCheckKeepsTheAccount(t *testing.T) {
	api, owner, ana, _ := ownerAndGuest(t)
	api.fill(t, blockedAna)
	api.exec(t, `DELETE FROM password_reset`)
	code := owner.mustReset(api.accountID(t, blockedAna))
	verified, free := holdVerify(t, api)
	answer := make(chan *http.Response, 1)
	go func() { answer <- ana.deleteAccount(goodSecret) }()
	receive(t, verified)
	api.mustChange(t, code, newSecret)
	free()

	wantProblem(t, receive(t, answer), http.StatusUnauthorized, "sem_sessao")
	api.wantPassword(t, blockedAna, newSecret, goodSecret)
	if api.count(t, "profile") != 1 || api.count(t, "invite") != 1 {
		t.Error("something of the person was erased")
	}
}

// Leaving must not be a way around the block, which a new invite would then lift.
func TestBlockDuringTheCheckKeepsTheAccount(t *testing.T) {
	api, owner, ana, id := ownerAndGuest(t)
	api.fill(t, blockedAna)
	saved := api.accountAsSaved(t, id)
	verified, free := holdVerify(t, api)
	answer := make(chan *http.Response, 1)
	go func() { answer <- ana.deleteAccount(goodSecret) }()
	receive(t, verified)
	owner.mustBlock(id)
	free()

	wantProblem(t, receive(t, answer), http.StatusUnauthorized, "sem_sessao")
	if api.accountAsSaved(t, id) != saved || api.count(t, "account WHERE blocked_at IS NOT NULL") != 1 {
		t.Error("the account changed or is not blocked")
	}
	if api.count(t, "profile") != 1 || api.count(t, "account_job") != 2 || api.count(t, "invite") != 1 {
		t.Error("something of the person was erased")
	}
}

func TestLoginCheckedBeforeTheDeletionOpensNoSession(t *testing.T) {
	api := newAPI(t)
	ana := api.guestBrowser(t, blockedAna)
	// The deletion goes through an instance whose checks are not held.
	other := api.secondInstance(t)
	verified, free := holdVerify(t, api)
	b := api.browser(t)
	entered := make(chan *http.Response, 1)
	go func() { entered <- b.enter(blockedAna, goodSecret) }()
	receive(t, verified)
	ana.through(other).mustDelete()
	free()

	response := receive(t, entered)
	if len(response.Cookies()) != 0 {
		t.Error("a session cookie was set")
	}
	wantProblem(t, response, http.StatusUnauthorized, "credenciais_invalidas")
	for _, table := range []string{"account", "session", "login_failure"} {
		if rows := api.count(t, table); rows != 0 {
			t.Errorf("%d rows in %s", rows, table)
		}
	}
}

func TestDeletionArrivingWhileALoginIsBeingSavedEndsTheNewSession(t *testing.T) {
	api := newAPI(t)
	ana := api.guestBrowser(t, blockedAna)
	// The trigger stops the login after it looked at the account and before it commits.
	api.exec(t, `CREATE FUNCTION wait_for_the_test() RETURNS trigger LANGUAGE plpgsql AS
		$$ BEGIN PERFORM pg_advisory_xact_lock(7); RETURN NEW; END $$`)
	api.exec(t, `CREATE TRIGGER hold AFTER INSERT ON session FOR EACH ROW EXECUTE FUNCTION wait_for_the_test()`)
	release := api.hold(t, `SELECT pg_advisory_xact_lock(7)`)

	b := api.browser(t)
	entered := make(chan int, 1)
	go func() { entered <- b.enter(blockedAna, goodSecret).StatusCode }()
	api.waitForLocks(t, 1)
	deleted := make(chan int, 1)
	go func() { deleted <- ana.deleteAccount(goodSecret).StatusCode }()
	api.waitForLocks(t, 2)
	release()

	if status := receive(t, entered); status != http.StatusOK {
		t.Errorf("logging in answered %d", status)
	}
	if status := receive(t, deleted); status != http.StatusNoContent {
		t.Errorf("deleting answered %d", status)
	}
	if left := api.count(t, "session"); left != 0 {
		t.Errorf("%d sessions stayed", left)
	}
	b.wantLoggedOut()
}

func TestTwoDeletionsAtOnceDeleteOnce(t *testing.T) {
	api := newAPI(t)
	ana := api.guestBrowser(t, blockedAna)
	verified, free := holdVerify(t, api)
	answers := make(chan int, 2)
	for range 2 {
		go func() { answers <- ana.deleteAccount(goodSecret).StatusCode }()
	}
	receive(t, verified)
	receive(t, verified)
	free()

	got := []int{receive(t, answers), receive(t, answers)}
	slices.Sort(got)
	if !slices.Equal(got, []int{http.StatusNoContent, http.StatusUnauthorized}) {
		t.Errorf("answers %v, want one 204 and one 401", got)
	}
	if left := api.count(t, "login_failure"); left != 0 {
		t.Errorf("%d wrong passwords stayed", left)
	}
}

// lateDeletion asks with a session that is still good, and the account goes before the attempt is counted.
func lateDeletion(t *testing.T, api *testAPI, meanwhile func()) *http.Response {
	t.Helper()
	ana := api.guestBrowser(t, blockedAna)
	hash := sha256.Sum256([]byte(blockedAna))
	release := api.hold(t, fmt.Sprintf(`SELECT pg_advisory_xact_lock(%d)`, int64(binary.BigEndian.Uint64(hash[:]))))
	answer := make(chan *http.Response, 1)
	go func() { answer <- ana.deleteAccount(goodSecret) }()
	api.waitForLocks(t, 1)
	meanwhile()
	release()
	return receive(t, answer)
}

func TestLateDeletionLeavesNoTraceOfThePerson(t *testing.T) {
	api := newAPI(t)
	response := lateDeletion(t, api, func() { api.exec(t, `DELETE FROM account`) })
	wantProblem(t, response, http.StatusUnauthorized, "sem_sessao")
	if left := api.count(t, "login_failure"); left != 0 {
		t.Errorf("%d wrong passwords stayed for an email without account", left)
	}
}

// The same email came back with a new invite: the old session must not erase the new account, nor its count.
func TestLateDeletionDoesNotTouchTheNewAccountOfTheEmail(t *testing.T) {
	api := newAPI(t)
	response := lateDeletion(t, api, func() {
		api.exec(t, `WITH old AS (DELETE FROM account RETURNING password_hash)
			INSERT INTO account (email, password_hash) SELECT 'outra@x.com', password_hash FROM old`)
		api.exec(t, `UPDATE account SET email = $1`, blockedAna)
		api.failedAt(t, blockedAna, 3, time.Minute)
	})
	wantProblem(t, response, http.StatusUnauthorized, "sem_sessao")
	if api.count(t, "account") != 1 || api.count(t, "login_failure") != 4 {
		t.Error("the new account or its count of wrong passwords was erased")
	}
}

// The invite is the last but one thing erased: if it fails, the account that was already gone comes back.
func TestFailureHalfwayErasesNothing(t *testing.T) {
	api := newAPI(t)
	ana := api.guestBrowser(t, blockedAna)
	api.fill(t, blockedAna)
	api.exec(t, `CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS
		$$ BEGIN RAISE EXCEPTION 'recusado' USING DETAIL = OLD.email; END $$`)
	api.exec(t, `CREATE TRIGGER refuse BEFORE DELETE ON invite FOR EACH ROW EXECUTE FUNCTION refuse()`)
	before := api.everyRow(t)

	response := ana.deleteAccount(goodSecret)

	wantProblem(t, response, http.StatusInternalServerError, "erro_interno")
	if len(response.Cookies()) != 0 {
		t.Error("the cookie was touched")
	}
	// The attempt stays counted, as in the login.
	delete(before, "login_failure")
	wantSameRows(t, before, api.everyRow(t))
	ana.wantStatus(http.StatusOK, http.MethodGet, accountPath)
	api.wantNoSecretOfDeletionInLogs(t, ana.cookie("fa_sessao"))
}

func (a *testAPI) wantNoSecretOfDeletionInLogs(t *testing.T, cookie string) {
	t.Helper()
	logs := a.logs.String()
	for _, secret := range []string{goodSecret, wrongSecret, blockedAna, cookie} {
		if secret == "" || strings.Contains(logs, secret) {
			t.Errorf("the logs hold %q", secret)
		}
	}
}

func TestLogOfADeletionHoldsOnlyTheAccountID(t *testing.T) {
	api := newAPI(t)
	ana := api.guestBrowser(t, blockedAna)
	id, cookie := api.accountID(t, blockedAna), ana.cookie("fa_sessao")
	ana.deleteAccount(wrongSecret)
	ana.mustDelete()

	if logs := api.logs.String(); !strings.Contains(logs, `"msg":"conta excluída","conta":"`+id+`"`) {
		t.Error("the logs do not tell which account was deleted")
	}
	api.wantNoSecretOfDeletionInLogs(t, cookie)
}
