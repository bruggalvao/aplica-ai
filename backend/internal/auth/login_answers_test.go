package auth_test

import (
	"crypto/sha256"
	"encoding/binary"
	"net/http"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"
)

// C7: the headers must tell no more than the body does. Date changes by itself, and the seconds left of a block
// depend on when it started.
func TestAccountAndNoAccountAnswerWithTheSameHeaders(t *testing.T) {
	api := withAccount(t)
	headers := func(email string, want int) http.Header {
		t.Helper()
		response := api.browser(t).enter(email, wrongSecret)
		if response.StatusCode != want {
			t.Fatalf("%s answered %d, want %d", email, response.StatusCode, want)
		}
		header := response.Header.Clone()
		header.Del("Date")
		header.Del("Retry-After")
		return header
	}

	known := headers("ana@x.com", http.StatusUnauthorized)
	unknown := headers("ninguem@x.com", http.StatusUnauthorized)
	if !reflect.DeepEqual(known, unknown) {
		t.Errorf("wrong password: %v with account and %v without", known, unknown)
	}

	for _, email := range limitedEmails {
		api.failedAt(t, email, 10, time.Minute)
	}
	known = headers("ana@x.com", http.StatusTooManyRequests)
	unknown = headers("ninguem@x.com", http.StatusTooManyRequests)
	if !reflect.DeepEqual(known, unknown) {
		t.Errorf("blocked: %v with account and %v without", known, unknown)
	}
}

// Capitals and spaces do not change an email, so they must not give ten more tries either.
func TestEverySpellingOfAnEmailSharesTheCount(t *testing.T) {
	api := withAccount(t)
	b := api.browser(t)
	for _, spelling := range []string{"Ana@x.com", "aNa@x.com", "ANA@X.COM", " ana@x.com", "ana@x.com "} {
		b.wrongPasswords(spelling, 2)
	}

	wantBlocked(t, b.enter("ana@x.com", goodSecret))
}

// The session and the end of the count are saved together. When saving fails, the browser gets no session and
// the attempt stays counted.
func TestSessionThatCannotBeSavedLeavesNoCookieAndKeepsTheCount(t *testing.T) {
	api := withAccount(t)
	api.exec(t, `CREATE FUNCTION refuse_session() RETURNS trigger LANGUAGE plpgsql AS
		$$ BEGIN RAISE EXCEPTION 'no session today'; END $$`)
	// Deferred: it fails at the commit, after everything inside the transaction worked.
	api.exec(t, `CREATE CONSTRAINT TRIGGER refuse_session AFTER INSERT ON session
		DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION refuse_session()`)

	response := api.browser(t).enter("ana@x.com", goodSecret)

	if len(response.Cookies()) != 0 {
		t.Error("the browser got a session that was not saved")
	}
	wantProblem(t, response, http.StatusInternalServerError, "erro_interno")
	if got := api.count(t, "login_failure"); got != 1 {
		t.Errorf("%d attempts counted, want 1", got)
	}
}

// The wait is never longer than the block, not even for a request that had to wait for its turn while the tenth
// wrong password was being saved: the clock that counts is the one after the wait.
func TestRetryAfterNeverPassesTheBlockAfterWaitingForItsTurn(t *testing.T) {
	api := withAccount(t)
	hash := sha256.Sum256([]byte("ana@x.com"))
	turn, err := api.pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = turn.Rollback(t.Context()) }()
	if _, err := turn.Exec(t.Context(), `SELECT pg_advisory_xact_lock($1)`, int64(binary.BigEndian.Uint64(hash[:]))); err != nil {
		t.Fatal(err)
	}

	b := api.browser(t)
	answer := make(chan *http.Response, 1)
	go func() { answer <- b.enter("ana@x.com", goodSecret) }()
	for waiting, deadline := 0, time.Now().Add(5*time.Second); waiting == 0; {
		if err := api.pool.QueryRow(t.Context(), `SELECT count(*) FROM pg_locks
			WHERE locktype = 'advisory' AND NOT granted
			AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
		if time.Now().After(deadline) {
			t.Fatal("the request never waited for the turn of its email")
		}
		time.Sleep(10 * time.Millisecond)
	}
	// Long enough for a clock read before the wait to show up as a second too many.
	time.Sleep(1500 * time.Millisecond)
	if _, err := turn.Exec(t.Context(), `INSERT INTO login_failure (email_hash, failed_at)
		SELECT $1, clock_timestamp() FROM generate_series(1, 10)`, hash[:]); err != nil {
		t.Fatal(err)
	}
	if err := turn.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}

	response := receive(t, answer)
	wait, err := strconv.Atoi(response.Header.Get("Retry-After"))
	if response.StatusCode != http.StatusTooManyRequests || err != nil || wait < 890 || wait > 900 {
		t.Errorf("got %d with Retry-After %q, want 429 and at most 900", response.StatusCode, response.Header.Get("Retry-After"))
	}
}

// 254 bytes is the longest address there is: it is an email like any other, not a mistake in the field.
func TestLongestEmailIsStillAnEmail(t *testing.T) {
	api := newAPI(t)
	email := strings.Repeat("a", 248) + "@x.com"

	wantProblem(t, api.browser(t).enter(email, wrongSecret), http.StatusUnauthorized, "credenciais_invalidas")
}
