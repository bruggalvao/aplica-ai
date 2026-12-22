-- name: OwnsApplication :one
SELECT EXISTS (SELECT 1 FROM application WHERE id = $1 AND account_id = $2);

-- Returns no row when the account already used this key.
-- name: CreateInterview :one
INSERT INTO interview (account_id, application_id, idempotency_key, request_hash, title, starts_at, minutes, time_zone, updated_at)
VALUES (@account_id, @application_id, @idempotency_key, @request_hash, @title, @starts_at, @minutes, @time_zone, @updated_at)
ON CONFLICT (account_id, idempotency_key) DO NOTHING
RETURNING id;

-- name: FindInterviewByKey :one
SELECT id, request_hash FROM interview WHERE account_id = $1 AND idempotency_key = $2;

-- name: FindInterview :one
SELECT id, application_id, title, starts_at, minutes, time_zone, cancelled, updated_at
FROM interview
WHERE id = $1 AND account_id = $2;

-- Makes other changes to this interview wait for this transaction.
-- name: LockInterview :exec
SELECT 1 FROM interview WHERE id = $1 AND account_id = $2 FOR UPDATE;

-- name: RescheduleInterview :exec
UPDATE interview
SET title = @title, starts_at = @starts_at, minutes = @minutes, time_zone = @time_zone, updated_at = @updated_at
WHERE id = @id AND account_id = @account_id;

-- name: CancelInterview :exec
UPDATE interview SET cancelled = @cancelled, updated_at = @updated_at
WHERE id = @id AND account_id = @account_id;

-- An interview is in the period when any part of it is. None lasts more than 480 minutes, so
-- earliest_start is the period's start minus 480 minutes, and the index is read only from there.
-- name: ListInterviewsInPeriod :many
SELECT id, application_id, title, starts_at, minutes, time_zone, cancelled, updated_at
FROM interview
WHERE account_id = @account_id
    AND starts_at < @until
    AND starts_at > @earliest_start
    AND starts_at + minutes * interval '1 minute' > @since
    AND (@include_cancelled::boolean OR NOT cancelled)
ORDER BY starts_at, id
LIMIT @page_size OFFSET @skipped;

-- The filters are the same as in ListInterviewsInPeriod.
-- name: CountInterviewsInPeriod :one
SELECT count(*)
FROM interview
WHERE account_id = @account_id
    AND starts_at < @until
    AND starts_at > @earliest_start
    AND starts_at + minutes * interval '1 minute' > @since
    AND (@include_cancelled::boolean OR NOT cancelled);

-- name: ListApplicationInterviews :many
SELECT id, application_id, title, starts_at, minutes, time_zone, cancelled, updated_at
FROM interview
WHERE application_id = $1 AND account_id = $2
ORDER BY starts_at, id;
