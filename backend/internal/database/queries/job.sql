-- Starts right after one job of the list, which may have been discarded since. The first page starts after infinity.
-- name: ListJobs :many
SELECT job.id, job.title, job.company, job.source, job.work_mode, job.city, job.abroad, job.level, job.url,
    (a.seen_at IS NULL)::boolean AS unseen, a.favorite, a.rating, a.found_at
FROM account_job a
JOIN job ON job.id = a.job_id
WHERE a.account_id = @account_id AND a.discarded_at IS NULL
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
    AND (@filter::text <> 'novas' OR a.seen_at IS NULL)
    AND (@filter::text <> 'favoritas' OR a.favorite)
    AND (@filter::text <> 'com_nota' OR a.rating IS NOT NULL);

-- name: FindJobPosition :one
SELECT found_at FROM account_job WHERE account_id = @account_id AND job_id = @job_id;

-- name: FindJob :one
SELECT job.id, job.title, job.company, job.source, job.work_mode, job.city, job.abroad, job.level, job.url,
    (a.seen_at IS NULL)::boolean AS unseen, a.favorite, a.rating, a.found_at,
    job.description, job.salary, job.published_at, (a.discarded_at IS NOT NULL)::boolean AS discarded
FROM account_job a
JOIN job ON job.id = a.job_id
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
