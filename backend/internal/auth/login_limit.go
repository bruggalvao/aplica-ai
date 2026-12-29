package auth

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/lucasmarujo/FastApply/backend/internal/database/queries"
)

// The login counts wrong passwords per email, in the database: a restart or another instance gives no new tries.
// It comes after the count of the origin, in origin_limit.go, so that a blocked origin spends no try of anybody's email.
// The database keeps a hash of the email, never the email.

const maxFailures = 10

const blockedPasswordLogin = "Foram muitas tentativas. Espere 15 minutos para tentar de novo."

// Past this age no block can still need a row: it takes ten in a window, and then lasts blockDuration.
const failureRetention = failureWindow + blockDuration

// reserveAttempt counts an attempt as wrong before the password is looked at, and commits before the calculation,
// so that requests arriving together cannot all pass the count. A right password erases it.
// It answers how long a blocked email still has to wait, and then counts nothing.
func (a *Auth) reserveAttempt(ctx context.Context, email string) (wait time.Duration, err error) {
	ctx, cancel := context.WithTimeout(ctx, saveTimeout)
	defer cancel()
	// Outside the transaction, so that the lock of this email is not held while rows of others are deleted.
	if err := a.queries.SweepLoginFailures(ctx, failureRetention.Seconds()); err != nil {
		return 0, err
	}
	hash := emailHash(email)
	err = pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		q := a.queries.WithTx(tx)
		if err := lockEmail(ctx, q, hash); err != nil {
			return err
		}
		failed, err := q.CountLoginFailures(ctx, hash)
		if err != nil {
			return err
		}
		sinceLast := time.Duration(failed.SecondsSinceLast * float64(time.Second))
		if failed.Total >= maxFailures && sinceLast < blockDuration {
			wait = blockDuration - sinceLast
			return nil
		}
		old := queries.DeleteOldLoginFailuresParams{EmailHash: hash, AgeSeconds: failureWindow.Seconds()}
		if err := q.DeleteOldLoginFailures(ctx, old); err != nil {
			return err
		}
		return q.AddLoginFailure(ctx, hash)
	})
	return wait, err
}

// lockEmail makes the transactions of one email take turns, in every instance, until each one ends.
func lockEmail(ctx context.Context, q *queries.Queries, hash []byte) error {
	return q.LockLoginEmail(ctx, int64(binary.BigEndian.Uint64(hash)))
}

func emailHash(email string) []byte {
	sum := sha256.Sum256([]byte(email))
	return sum[:]
}
