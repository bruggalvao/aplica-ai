package auth

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"math"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
	"github.com/lucasmarujo/FastApply/backend/internal/problem"
	"github.com/lucasmarujo/FastApply/backend/internal/request"
)

const (
	failureWindow = 15 * time.Minute
	blockDuration = 15 * time.Minute
)

// originLimit is how many mistakes about one subject an origin can make in failureWindow. The subjects do not mix.
type originLimit struct {
	scope       string
	maxMistakes int64
}

var (
	// Looser than the others, because a company, a school or a phone carrier puts many people behind one address.
	loginLimit  = originLimit{scope: "login", maxMistakes: 30}
	inviteLimit = originLimit{scope: "convite", maxMistakes: 10}
	resetLimit  = originLimit{scope: "senha", maxMistakes: 10}
)

// originAttempt is one request already counted as a mistake of its origin. settle takes it back unless it was one.
type originAttempt struct {
	id      int64
	mistake bool
}

// reserveOrigin counts before the password or the link is looked at, and commits, for the same reason as
// reserveAttempt. It answers how long a blocked origin still has to wait, and then counts nothing.
func (a *Auth) reserveOrigin(ctx context.Context, limit originLimit, origin netip.Prefix) (
	attempt *originAttempt, wait time.Duration, err error,
) {
	ctx, cancel := context.WithTimeout(ctx, saveTimeout)
	defer cancel()
	if err := a.queries.SweepOriginAttempts(ctx, failureRetention.Seconds()); err != nil {
		return nil, 0, err
	}
	hash := originHash(limit.scope, origin)
	attempt = &originAttempt{}
	err = pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		if err := q.LockOrigin(ctx, int64(binary.BigEndian.Uint64(hash))); err != nil {
			return err
		}
		counted, err := q.CountOriginAttempts(ctx, queries.CountOriginAttemptsParams{Scope: limit.scope, OriginHash: hash})
		if err != nil {
			return err
		}
		sinceLast := time.Duration(counted.SecondsSinceLast * float64(time.Second))
		if counted.Total >= limit.maxMistakes && sinceLast < blockDuration {
			wait = blockDuration - sinceLast
			return nil
		}
		if err := q.DeleteOldOriginAttempts(ctx, queries.DeleteOldOriginAttemptsParams{
			Scope: limit.scope, OriginHash: hash, AgeSeconds: failureWindow.Seconds(),
		}); err != nil {
			return err
		}
		attempt.id, err = q.AddOriginAttempt(ctx, queries.AddOriginAttemptParams{Scope: limit.scope, OriginHash: hash})
		return err
	})
	return attempt, wait, err
}

// settle erases only this attempt, never the other mistakes of the origin: otherwise an account of one's own would
// be enough to start the count again. It runs even when the person has already given up on the answer.
func (a *Auth) settle(ctx context.Context, attempt *originAttempt) {
	if attempt.mistake {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), saveTimeout)
	defer cancel()
	if err := a.queries.DeleteOriginAttempt(ctx, attempt.id); err != nil {
		a.log.ErrorContext(ctx, "a tentativa não foi devolvida à origem e vence sozinha", "erro", err)
	}
}

// failAttempt answers err. Only a wrong password or a dead link stays counted against the origin.
func (a *Auth) failAttempt(w http.ResponseWriter, r *http.Request, attempt *originAttempt, err error) {
	attempt.mistake = errors.Is(err, errWrongCredentials) || errors.Is(err, errInvalidInvite) || errors.Is(err, errDeadLink)
	request.Fail(w, r, a.log, err)
}

// limitOrigin answers a blocked origin before next reads anything.
func (a *Auth) limitOrigin(limit originLimit, next func(http.ResponseWriter, *http.Request, *originAttempt)) http.Handler {
	return noStore(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		attempt, wait, err := a.reserveOrigin(r.Context(), limit, a.origin(r))
		if err != nil {
			request.Fail(w, r, a.log, err)
			return
		}
		if wait > 0 {
			tooMany(w, wait, blockedOrigin)
			return
		}
		defer a.settle(r.Context(), attempt)
		next(w, r, attempt)
	}))
}

func originHash(scope string, origin netip.Prefix) []byte {
	sum := sha256.Sum256([]byte(scope + " " + origin.String()))
	return sum[:]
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
		a.warnUnknownOrigin()
	}
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	address, _ := netip.ParseAddr(host)
	return address
}

// warnUnknownOrigin says that API_PROXIES does not match what is in front of the API: everybody then counts as the
// address of the proxy, and blocks each other. At most once a minute, and without the address.
func (a *Auth) warnUnknownOrigin() {
	now, last := time.Now().Unix(), a.originWarnedAt.Load()
	if now-last >= 60 && a.originWarnedAt.CompareAndSwap(last, now) {
		a.log.Warn("a origem do pedido não pôde ser lida: confira API_PROXIES")
	}
}
