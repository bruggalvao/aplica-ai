package auth

import (
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
	"time"
)

type clock struct{ now time.Time }

func (c *clock) advance(by time.Duration) { c.now = c.now.Add(by) }

func newClockedAttempts() (*attempts, *clock) {
	c := &clock{time.Date(2026, 12, 14, 12, 0, 0, 0, time.UTC)}
	return newAttempts(func() time.Time { return c.now }), c
}

func failTimes(a *attempts, origin netip.Prefix, times int) {
	for range times {
		a.fail(origin)
	}
}

var (
	home   = netip.MustParsePrefix("203.0.113.1/32")
	office = netip.MustParsePrefix("203.0.113.2/32")
)

func TestTenthFailureBlocksOnlyThatOriginForFifteenMinutes(t *testing.T) {
	a, clock := newClockedAttempts()
	failTimes(a, home, 9)
	if wait := a.blockedFor(home); wait != 0 {
		t.Fatalf("blocked for %v after 9 failures", wait)
	}
	a.fail(home)
	if wait := a.blockedFor(home); wait != 15*time.Minute {
		t.Fatalf("blocked for %v after 10 failures", wait)
	}
	if wait := a.blockedFor(office); wait != 0 {
		t.Errorf("another origin is blocked for %v", wait)
	}

	clock.advance(15*time.Minute - time.Second)
	if a.blockedFor(home) == 0 {
		t.Error("released one second early")
	}
	clock.advance(time.Second)
	if wait := a.blockedFor(home); wait != 0 {
		t.Errorf("still blocked for %v", wait)
	}
	failTimes(a, home, 9)
	if a.blockedFor(home) != 0 {
		t.Error("failures from before the block still count")
	}
}

func TestOnlyFailuresFromTheLastFifteenMinutesCount(t *testing.T) {
	a, clock := newClockedAttempts()
	a.fail(home)
	clock.advance(time.Minute)
	failTimes(a, home, 8)
	clock.advance(14 * time.Minute)
	a.fail(home)
	if a.blockedFor(home) != 0 {
		t.Fatal("a failure from 15 minutes ago still counts")
	}
	a.fail(home)
	if a.blockedFor(home) == 0 {
		t.Fatal("10 failures within 15 minutes did not block")
	}
}

func TestSuccessClearsTheCount(t *testing.T) {
	a, _ := newClockedAttempts()
	failTimes(a, home, 9)
	a.succeed(home)
	failTimes(a, home, 9)
	if a.blockedFor(home) != 0 {
		t.Error("failures from before the success still count")
	}
}

func TestOldOriginsAreForgotten(t *testing.T) {
	a, clock := newClockedAttempts()
	failTimes(a, home, 10)
	clock.advance(16 * time.Minute)
	a.fail(office)
	if len(a.origins) != 1 {
		t.Errorf("%d origins kept in memory", len(a.origins))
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
			if got := (&Auth{proxies: test.proxies}).origin(r).String(); got != test.want {
				t.Errorf("origin = %s, want %s", got, test.want)
			}
		})
	}
}
