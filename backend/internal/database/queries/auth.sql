-- name: CreateSession :exec
INSERT INTO session (account_id, token_hash, user_agent, expires_at)
VALUES (@account_id, @token_hash, @user_agent, now() + make_interval(secs => @lifetime_seconds::float8));

-- Only a live session is extended, so one that ended never comes back.
-- name: RenewSession :execrows
UPDATE session SET expires_at = now() + make_interval(secs => @lifetime_seconds::float8)
WHERE id = @id AND expires_at > now()
  AND expires_at <= now() + make_interval(secs => @renew_below_seconds::float8);

-- name: DeleteExpiredSessions :exec
DELETE FROM session WHERE account_id = $1 AND expires_at <= now();

-- name: DeleteSessionByToken :exec
DELETE FROM session WHERE token_hash = $1;

-- name: ListSessions :many
SELECT id, user_agent, created_at, expires_at
FROM session
WHERE account_id = $1 AND expires_at > now()
ORDER BY created_at DESC, id DESC;

-- The account is part of the condition, so nobody can end a session that is not theirs.
-- name: DeleteSession :execrows
DELETE FROM session WHERE id = $1 AND account_id = $2 AND expires_at > now();

-- name: FindSession :one
SELECT session.id AS session_id, account.id AS account_id, account.created_at, account.email, account.owner,
    (session.expires_at <= now() + make_interval(secs => @renew_below_seconds::float8))::boolean AS renewal_due
FROM session
JOIN account ON account.id = session.account_id
WHERE session.token_hash = @token_hash AND session.expires_at > now() AND account.blocked_at IS NULL;

-- The database clock decides if an invite is still alive.
-- name: FindLiveInvite :one
SELECT email FROM invite WHERE token_hash = $1 AND expires_at > now();

-- Deleting is how an invite is used: of two requests with the same one, only one gets the row.
-- name: UseInvite :one
DELETE FROM invite WHERE token_hash = $1 AND expires_at > now() RETURNING email;

-- name: HasOwner :one
SELECT EXISTS (SELECT 1 FROM account WHERE owner);

-- name: CreateAccount :one
INSERT INTO account (email, password_hash, owner)
VALUES (@email, @password_hash, @owner)
RETURNING id, created_at;

-- Two attempts for one email go one at a time, in this process and in any other on the same database.
-- name: LockLoginEmail :exec
SELECT pg_advisory_xact_lock(@key::bigint);

-- It must be a command of its own, after the lock: in the same one it would count the rows as they were before waiting.
-- The clock is clock_timestamp() because now() is when the transaction started, which is before it waited.
-- name: CountLoginFailures :one
SELECT count(*) AS total, COALESCE(EXTRACT(EPOCH FROM clock_timestamp() - max(failed_at)), 0)::float8 AS seconds_since_last
FROM login_failure
WHERE email_hash = $1;

-- name: AddLoginFailure :exec
INSERT INTO login_failure (email_hash, failed_at) VALUES ($1, clock_timestamp());

-- name: DeleteOldLoginFailures :exec
DELETE FROM login_failure
WHERE email_hash = @email_hash AND failed_at <= clock_timestamp() - make_interval(secs => @age_seconds::float8);

-- name: DeleteLoginFailures :exec
DELETE FROM login_failure WHERE email_hash = $1;

-- Rows of any email that no block can still need. A few at a time, and skipping the ones another request holds.
-- name: SweepLoginFailures :exec
DELETE FROM login_failure
WHERE id IN (
    SELECT id FROM login_failure
    WHERE failed_at <= (SELECT clock_timestamp()) - make_interval(secs => @age_seconds::float8)
    LIMIT 100
    FOR UPDATE SKIP LOCKED
);

-- The same as for the emails: two attempts of one origin go one at a time, in every instance.
-- name: LockOrigin :exec
SELECT pg_advisory_xact_lock(@key::bigint);

-- After the lock and with clock_timestamp(), for the reasons in CountLoginFailures.
-- name: CountOriginAttempts :one
SELECT count(*) AS total, COALESCE(EXTRACT(EPOCH FROM clock_timestamp() - max(created_at)), 0)::float8 AS seconds_since_last
FROM origin_attempt
WHERE scope = @scope AND origin_hash = @origin_hash;

-- name: AddOriginAttempt :one
INSERT INTO origin_attempt (scope, origin_hash, created_at) VALUES (@scope, @origin_hash, clock_timestamp())
RETURNING id;

-- name: DeleteOldOriginAttempts :exec
DELETE FROM origin_attempt
WHERE scope = @scope AND origin_hash = @origin_hash
    AND created_at <= clock_timestamp() - make_interval(secs => @age_seconds::float8);

-- name: DeleteOriginAttempt :exec
DELETE FROM origin_attempt WHERE id = @id;

-- name: SweepOriginAttempts :exec
DELETE FROM origin_attempt
WHERE id IN (
    SELECT id FROM origin_attempt
    WHERE created_at <= (SELECT clock_timestamp()) - make_interval(secs => @age_seconds::float8)
    LIMIT 100
    FOR UPDATE SKIP LOCKED
);

-- name: FindPasswordAccount :one
SELECT id, password_hash, owner, created_at
FROM account
WHERE email = @email;

-- name: ListPeople :many
SELECT id, email, owner, created_at, (blocked_at IS NOT NULL)::boolean AS blocked
FROM account
ORDER BY owner DESC, created_at, id;

-- The share lock makes the login and a block of the same account take turns: a block that is being saved is
-- waited for and seen, and one that arrives after waits for the new session and ends it.
-- The hash comes back too: a password that changed after it was checked opens no session.
-- name: LockLoginAccount :one
SELECT (blocked_at IS NOT NULL)::boolean AS blocked, password_hash FROM account WHERE id = @id FOR SHARE;

-- The owner is never marked. A second block keeps the first moment.
-- name: BlockAccount :execrows
UPDATE account SET blocked_at = COALESCE(blocked_at, now()) WHERE id = @id AND NOT owner;

-- name: UnblockAccount :execrows
UPDATE account SET blocked_at = NULL WHERE id = @id;

-- One command checks and deletes: a block or a new password that is being saved is waited for and seen.
-- The owner is never deleted.
-- name: DeleteAccount :execrows
DELETE FROM account
WHERE id = @id AND password_hash = @password_hash AND NOT owner AND blocked_at IS NULL;

-- name: DeleteInvitesOf :exec
DELETE FROM invite WHERE email = @email;

-- A command of its own, after the block: in the same one it would miss a session saved while the block waited.
-- name: DeleteAccountSessions :exec
DELETE FROM session WHERE account_id = $1;

-- name: ListLiveInvites :many
SELECT id, email, created_at, expires_at
FROM invite
WHERE expires_at > now()
ORDER BY created_at DESC, id DESC;

-- A new id on replacement, so that cancelling from an old screen cannot kill the new invite.
-- name: SaveInvite :one
INSERT INTO invite (email, token_hash, expires_at)
VALUES (@email, @token_hash, now() + make_interval(secs => @lifetime_seconds::float8))
ON CONFLICT (email) DO UPDATE
SET id = EXCLUDED.id, token_hash = EXCLUDED.token_hash, created_at = EXCLUDED.created_at, expires_at = EXCLUDED.expires_at
RETURNING id, created_at, expires_at;

-- name: HasAccount :one
SELECT EXISTS (SELECT 1 FROM account WHERE email = @email);

-- name: DeleteInvite :execrows
DELETE FROM invite WHERE id = @id AND expires_at > now();

-- name: DeleteExpiredInvites :exec
DELETE FROM invite WHERE expires_at <= now();

-- Generating and blocking take turns on this lock: a block that is being saved is waited for and seen.
-- name: LockAccountForReset :one
SELECT owner, (blocked_at IS NOT NULL)::boolean AS blocked FROM account WHERE id = @id FOR UPDATE;

-- A new link for the same account replaces the one before.
-- name: SavePasswordReset :one
INSERT INTO password_reset (account_id, token_hash, expires_at)
VALUES (@account_id, @token_hash, now() + make_interval(secs => @lifetime_seconds::float8))
ON CONFLICT (account_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at
RETURNING expires_at;

-- name: FindPasswordReset :one
SELECT account.id, account.email
FROM password_reset
JOIN account ON account.id = password_reset.account_id
WHERE password_reset.token_hash = @token_hash AND password_reset.expires_at > now() AND account.blocked_at IS NULL;

-- The owner, while this emergency code was not the last one used.
-- name: FindEmergencyAccount :one
SELECT id, email FROM account WHERE owner AND emergency_code_used IS DISTINCT FROM @code_hash::bytea;

-- name: SetPassword :execrows
UPDATE account SET password_hash = @password_hash WHERE id = @id AND blocked_at IS NULL;

-- One command changes the password and spends the code: of two requests with it, only one finds the row.
-- name: SetPasswordWithEmergencyCode :execrows
UPDATE account SET password_hash = @password_hash, emergency_code_used = @code_hash::bytea
WHERE id = @id AND owner AND emergency_code_used IS DISTINCT FROM @code_hash::bytea;

-- Deleting is how a link is used: of two requests with the same one, only one gets the row.
-- name: UsePasswordReset :execrows
DELETE FROM password_reset WHERE account_id = @account_id AND token_hash = @token_hash AND expires_at > now();

-- name: DeletePasswordReset :exec
DELETE FROM password_reset WHERE account_id = @account_id;
