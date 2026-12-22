-- Returns no row when the account already used this key.
-- name: CreateApplication :one
INSERT INTO application (account_id, idempotency_key, company, role, platform, search_text, sent_at, updated_at)
VALUES (@account_id, @idempotency_key, @company, @role, @platform, @search_text, @sent_at, @sent_at)
ON CONFLICT (account_id, idempotency_key) DO NOTHING
RETURNING id;

-- name: FindApplicationByKey :one
SELECT id FROM application WHERE account_id = $1 AND idempotency_key = $2;

-- name: AddStage :exec
INSERT INTO application_stage (application_id, position, stage, entered_at)
VALUES ($1, $2, $3, $4);

-- name: RemoveStage :exec
DELETE FROM application_stage WHERE application_id = $1 AND position = $2;

-- Makes other changes to this application wait for this transaction.
-- name: LockApplication :exec
SELECT 1 FROM application WHERE id = $1 AND account_id = $2 FOR UPDATE;

-- name: UpdateApplication :exec
UPDATE application SET notes = $3, archived = $4, updated_at = $5 WHERE id = $1 AND account_id = $2;

-- name: FindApplication :one
SELECT id, company, role, platform, notes, archived, sent_at, updated_at,
    ARRAY(SELECT s.stage FROM application_stage s WHERE s.application_id = application.id ORDER BY s.position)::text[] AS stages,
    ARRAY(SELECT s.entered_at FROM application_stage s WHERE s.application_id = application.id ORDER BY s.position)::timestamptz[] AS entered
FROM application
WHERE id = $1 AND account_id = $2;

-- name: ListApplications :many
SELECT id, company, role, platform, notes, archived, sent_at, updated_at,
    ARRAY(SELECT s.stage FROM application_stage s WHERE s.application_id = application.id ORDER BY s.position)::text[] AS stages,
    ARRAY(SELECT s.entered_at FROM application_stage s WHERE s.application_id = application.id ORDER BY s.position)::timestamptz[] AS entered
FROM application
WHERE account_id = @account_id
    AND (@include_archived::boolean OR NOT archived)
    AND (@platform::text = '' OR platform = @platform)
    AND (@search::text = '' OR strpos(search_text, @search) > 0)
    AND (@stage::text = '' OR @stage = (SELECT s.stage FROM application_stage s WHERE s.application_id = application.id ORDER BY s.position DESC LIMIT 1))
ORDER BY sent_at DESC, id DESC
LIMIT @page_size OFFSET @skipped;

-- The filters are the same as in ListApplications.
-- name: CountApplications :one
SELECT count(*)
FROM application
WHERE account_id = @account_id
    AND (@include_archived::boolean OR NOT archived)
    AND (@platform::text = '' OR platform = @platform)
    AND (@search::text = '' OR strpos(search_text, @search) > 0)
    AND (@stage::text = '' OR @stage = (SELECT s.stage FROM application_stage s WHERE s.application_id = application.id ORDER BY s.position DESC LIMIT 1));
