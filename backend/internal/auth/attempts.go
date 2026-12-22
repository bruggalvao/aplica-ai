package auth

import (
	"math"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/lucasmarujo/FastApply/backend/internal/problem"
)

const (
	maxFailures   = 10
	failureWindow = 15 * time.Minute
	blockDuration = 15 * time.Minute
)

// attempts counts refusals per origin, in the memory of this process.
type attempts struct {
	now func() time.Time

	mu        sync.Mutex
	origins   map[netip.Prefix]*failures
	nextSweep time.Time
}

type failures struct {
	times        []time.Time
	blockedUntil time.Time
}

func newAttempts(now func() time.Time) *attempts {
	return &attempts{now: now, origins: map[netip.Prefix]*failures{}}
}

// blockedFor returns how long the origin still has to wait, or zero.
func (a *attempts) blockedFor(origin netip.Prefix) time.Duration {
	a.mu.Lock()
	defer a.mu.Unlock()
	if found := a.origins[origin]; found != nil {
		return max(0, found.blockedUntil.Sub(a.now()))
	}
	return 0
}

func (a *attempts) fail(origin netip.Prefix) {
	a.mu.Lock()
	defer a.mu.Unlock()
	now := a.now()
	a.sweep(now)
	found := a.origins[origin]
	if found == nil {
		found = &failures{}
		a.origins[origin] = found
	}
	found.forget(now)
	found.times = append(found.times, now)
	if len(found.times) >= maxFailures {
		found.times = nil
		found.blockedUntil = now.Add(blockDuration)
	}
}

func (a *attempts) succeed(origin netip.Prefix) {
	a.mu.Lock()
	defer a.mu.Unlock()
	delete(a.origins, origin)
}

// sweep keeps the map from growing forever.
func (a *attempts) sweep(now time.Time) {
	if now.Before(a.nextSweep) {
		return
	}
	a.nextSweep = now.Add(time.Minute)
	for origin, found := range a.origins {
		if found.forget(now); len(found.times) == 0 && !found.blockedUntil.After(now) {
			delete(a.origins, origin)
		}
	}
}

func (f *failures) forget(now time.Time) {
	expired := 0
	for expired < len(f.times) && now.Sub(f.times[expired]) >= failureWindow {
		expired++
	}
	f.times = f.times[expired:]
}

// limitAttempts answers a blocked origin with detail, before next reads anything.
func (a *Auth) limitAttempts(counter *attempts, detail string, next http.HandlerFunc) http.Handler {
	return noStore(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if wait := counter.blockedFor(a.origin(r)); wait > 0 {
			tooMany(w, wait, detail)
			return
		}
		next(w, r)
	}))
}

// tooMany answers that the same request may work after wait.
func tooMany(w http.ResponseWriter, wait time.Duration, detail string) {
	w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
	problem.Write(w, http.StatusTooManyRequests, problem.TooManyAttempts, detail)
}

// origin groups IPv6 by /64, because a single home connection owns a whole block.
func (a *Auth) origin(r *http.Request) netip.Prefix {
	address := a.clientAddress(r).Unmap().WithZone("")
	bits := address.BitLen()
	if address.Is6() {
		bits = 64
	}
	prefix, _ := address.Prefix(bits)
	return prefix
}

// clientAddress trusts X-Forwarded-For only as far as our own proxies wrote it: anything further left is up to the caller.
func (a *Auth) clientAddress(r *http.Request) netip.Addr {
	if a.proxies > 0 {
		hops := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
		if len(hops) >= a.proxies {
			if address, err := netip.ParseAddr(strings.TrimSpace(hops[len(hops)-a.proxies])); err == nil {
				return address
			}
		}
	}
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	address, _ := netip.ParseAddr(host)
	return address
}
