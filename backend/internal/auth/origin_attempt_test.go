package auth

import (
	"bytes"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"

	"github.com/lucasmarujo/FastApply/backend/internal/database/databasetest"
	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
)

var (
	home   = netip.MustParsePrefix("203.0.113.1/32")
	office = netip.MustParsePrefix("203.0.113.2/32")
)

// inviteCount is the count of dead invite links in a real database. Time passes by making every row older.
type inviteCount struct {
	t    *testing.T
	auth *Auth
}

func newInviteCount(t *testing.T) inviteCount {
	t.Helper()
	pool := databasetest.New(t)
	return inviteCount{t, &Auth{pool: pool, queries: queries.New(pool), log: slog.New(slog.DiscardHandler)}}
}

func (c inviteCount) reserve(origin netip.Prefix) (*originAttempt, time.Duration) {
	c.t.Helper()
	attempt, wait, err := c.auth.reserveOrigin(c.t.Context(), inviteLimit, origin)
	if err != nil {
		c.t.Fatal(err)
	}
	return attempt, wait
}

func (c inviteCount) fail(origin netip.Prefix, times int) {
	c.t.Helper()
	for i := range times {
		if _, wait := c.reserve(origin); wait != 0 {
			c.t.Fatalf("failure %d was already blocked for %v", i+1, wait)
		}
	}
}

func (c inviteCount) blockedFor(origin netip.Prefix) time.Duration {
	c.t.Helper()
	attempt, wait := c.reserve(origin)
	if wait == 0 {
		c.auth.settle(c.t.Context(), attempt)
	}
	return wait
}

func (c inviteCount) advance(by time.Duration) {
	c.t.Helper()
	_, err := c.auth.pool.Exec(c.t.Context(),
		`UPDATE origin_attempt SET created_at = created_at - make_interval(secs => $1)`, by.Seconds())
	if err != nil {
		c.t.Fatal(err)
	}
}

func TestTenthFailureBlocksOnlyThatOriginForFifteenMinutes(t *testing.T) {
	c := newInviteCount(t)
	c.fail(home, 9)
	if wait := c.blockedFor(home); wait != 0 {
		t.Fatalf("blocked for %v after 9 failures", wait)
	}
	c.fail(home, 1)
	if wait := c.blockedFor(home); wait <= 15*time.Minute-10*time.Second || wait > 15*time.Minute {
		t.Fatalf("blocked for %v after 10 failures", wait)
	}
	if wait := c.blockedFor(office); wait != 0 {
		t.Errorf("another origin is blocked for %v", wait)
	}

	// Ten seconds and not one, because the clock of the database keeps running during the test.
	c.advance(15*time.Minute - 10*time.Second)
	if c.blockedFor(home) == 0 {
		t.Error("released ten seconds early")
	}
	c.advance(10 * time.Second)
	if wait := c.blockedFor(home); wait != 0 {
		t.Errorf("still blocked for %v", wait)
	}
	c.fail(home, 9)
	if c.blockedFor(home) != 0 {
		t.Error("failures from before the block still count")
	}
}

func TestOnlyFailuresFromTheLastFifteenMinutesCount(t *testing.T) {
	c := newInviteCount(t)
	c.fail(home, 1)
	c.advance(time.Minute)
	c.fail(home, 8)
	c.advance(14 * time.Minute)
	c.fail(home, 1)
	if c.blockedFor(home) != 0 {
		t.Fatal("a failure from 15 minutes ago still counts")
	}
	c.fail(home, 1)
	if c.blockedFor(home) == 0 {
		t.Fatal("10 failures within 15 minutes did not block")
	}
}

func TestOldOriginsAreForgotten(t *testing.T) {
	c := newInviteCount(t)
	c.fail(home, 10)
	c.advance(31 * time.Minute)
	c.fail(office, 1)
	var rows int
	if err := c.auth.pool.QueryRow(t.Context(), `SELECT count(*) FROM origin_attempt`).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != 1 {
		t.Errorf("%d attempts kept in the database", rows)
	}
}

// A wrong API_PROXIES puts everybody in one origin, so it must show, but not once per request.
func TestUnreadableOriginWarnsOnceAMinuteWithoutTheAddress(t *testing.T) {
	var logs bytes.Buffer
	a := &Auth{proxies: 2, log: slog.New(slog.NewTextHandler(&logs, nil))}
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.RemoteAddr = "198.51.100.7:1234"
	r.Header.Set("X-Forwarded-For", "203.0.113.1")
	for range 3 {
		a.origin(r)
	}
	if got := strings.Count(logs.String(), "API_PROXIES"); got != 1 {
		t.Errorf("%d warnings in the same minute, want 1", got)
	}
	a.originWarnedAt.Add(-60)
	a.origin(r)
	if got := strings.Count(logs.String(), "API_PROXIES"); got != 2 {
		t.Errorf("%d warnings a minute later, want 2", got)
	}
	if strings.Contains(logs.String(), "198.51.100.7") || strings.Contains(logs.String(), "203.0.113.1") {
		t.Errorf("the address is in the log: %s", logs.String())
	}
}

func TestOriginOfTheRequest(t *testing.T) {
	for name, test := range map[string]struct {
		proxies   int
		remote    string
		forwarded []string
		want      string
	}{
		"no proxy ignores the header":       {0, "198.51.100.7:1234", []string{"203.0.113.1"}, "198.51.100.7/32"},
		"one proxy":                         {1, "10.0.0.1:1234", []string{"203.0.113.1"}, "203.0.113.1/32"},
		"one proxy and a forged entry":      {1, "10.0.0.1:1234", []string{"1.1.1.1, 203.0.113.1"}, "203.0.113.1/32"},
		"two proxies":                       {2, "10.0.0.1:1234", []string{"1.1.1.1, 203.0.113.1, 10.0.0.2"}, "203.0.113.1/32"},
		"two proxies in two headers":        {2, "10.0.0.1:1234", []string{"203.0.113.1", "10.0.0.2"}, "203.0.113.1/32"},
		"fewer entries than proxies":        {2, "198.51.100.7:1234", []string{"203.0.113.1"}, "198.51.100.7/32"},
		"entry that is not an address":      {1, "198.51.100.7:1234", []string{"unknown"}, "198.51.100.7/32"},
		"IPv6 counts by /64":                {0, "[2001:db8:1:2:3:4:5:6]:1234", nil, "2001:db8:1:2::/64"},
		"IPv4 written as IPv6 stays single": {0, "[::ffff:198.51.100.7]:1234", nil, "198.51.100.7/32"},
	} {
		t.Run(name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodGet, "/", nil)
			r.RemoteAddr = test.remote
			for _, value := range test.forwarded {
				r.Header.Add("X-Forwarded-For", value)
			}
			if got := (&Auth{proxies: test.proxies, log: slog.New(slog.DiscardHandler)}).origin(r).String(); got != test.want {
				t.Errorf("origin = %s, want %s", got, test.want)
			}
		})
	}
}
