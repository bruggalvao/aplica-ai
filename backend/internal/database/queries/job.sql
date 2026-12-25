-- Starts right after one job of the list, which may have been discarded since. The first page starts after infinity.
-- name: ListJobs :many
SELECT job.id, job.title, job.company, job.source, job.work_mode, job.city, job.abroad, job.level, job.url,
    (a.seen_at IS NULL)::boolean AS unseen, a.favorite, a.rating, a.found_at
FROM account_job a
JOIN job ON job.id = a.job_id
WHERE a.account_id = @account_id AND a.discarded_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM application p WHERE p.account_id = a.account_id AND p.job_id = a.job_id)
    AND (a.found_at, a.job_id) < (sqlc.narg(after_found_at)::timestamptz, @after_id::uuid)
    AND (@filter::text <> 'novas' OR a.seen_at IS NULL)
    AND (@filter::text <> 'favoritas' OR a.favorite)
    AND (@filter::text <> 'com_nota' OR a.rating IS NOT NULL)
ORDER BY a.found_at DESC, a.job_id DESC
LIMIT @page_size;

-- The filters are the same as in ListJobs.
-- name: CountJobs :one
SELECT count(*)
FROM account_job a
WHERE a.account_id = @account_id AND a.discarded_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM application p WHERE p.account_id = a.account_id AND p.job_id = a.job_id)
    AND (@filter::text <> 'novas' OR a.seen_at IS NULL)
    AND (@filter::text <> 'favoritas' OR a.favorite)
    AND (@filter::text <> 'com_nota' OR a.rating IS NOT NULL);

-- name: FindJobPosition :one
SELECT found_at FROM account_job WHERE account_id = @account_id AND job_id = @job_id;

-- name: FindJob :one
SELECT job.id, job.title, job.company, job.source, job.work_mode, job.city, job.abroad, job.level, job.url,
    (a.seen_at IS NULL)::boolean AS unseen, a.favorite, a.rating, a.found_at,
    job.description, job.salary, job.published_at, (a.discarded_at IS NOT NULL)::boolean AS discarded,
    p.id AS application_id,
    COALESCE((SELECT s.stage FROM application_stage s WHERE s.application_id = p.id ORDER BY s.position DESC LIMIT 1), '')::text AS stage
FROM account_job a
JOIN job ON job.id = a.job_id
LEFT JOIN application p ON p.account_id = a.account_id AND p.job_id = a.job_id
WHERE a.account_id = @account_id AND a.job_id = @job_id;

-- name: MarkJobSeen :execrows
UPDATE account_job SET seen_at = COALESCE(seen_at, now()) WHERE account_id = @account_id AND job_id = @job_id;

-- name: SetJobFavorite :execrows
UPDATE account_job SET favorite = @favorite WHERE account_id = @account_id AND job_id = @job_id;

-- name: DiscardJob :execrows
UPDATE account_job SET discarded_at = COALESCE(discarded_at, now()) WHERE account_id = @account_id AND job_id = @job_id;

-- name: RestoreJob :execrows
UPDATE account_job SET discarded_at = NULL WHERE account_id = @account_id AND job_id = @job_id;

-- name: SetJobRating :execrows
UPDATE account_job SET rating = @rating WHERE account_id = @account_id AND job_id = @job_id;

-- Makes other changes to this job by this person wait for this transaction, and keeps the job as it is until the end.
-- name: LockJob :one
SELECT job.title, job.company
FROM account_job a
JOIN job ON job.id = a.job_id
WHERE a.account_id = @account_id AND a.job_id = @job_id
FOR UPDATE OF a FOR SHARE OF job;

-- name: HasJobApplication :one
SELECT EXISTS (SELECT 1 FROM application WHERE account_id = @account_id AND job_id = @job_id::uuid);

-- Copies the job. Returns no row when the person already applied to it.
-- The space in the key keeps it apart from the ones that people send, which cannot have it.
-- name: ApplyToJob :one
INSERT INTO application (account_id, idempotency_key, company, role, platform, search_text, sent_at, updated_at,
    job_id, job_url, job_description, job_level, job_work_mode, job_city, job_abroad, job_salary)
SELECT @account_id, 'vaga: ' || id, company, title, source, @search_text, @sent_at, @sent_at,
    id, url, description, level, work_mode, city, abroad, salary
FROM job
WHERE job.id = @job_id
ON CONFLICT (account_id, job_id) DO NOTHING
RETURNING id;

-- The stages and interviews go with it.
-- name: DeleteJobApplication :exec
DELETE FROM application WHERE account_id = @account_id AND job_id = @job_id::uuid;
