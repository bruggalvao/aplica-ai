-- name: FindProfile :one
SELECT * FROM profile WHERE account_id = $1;

-- Replaces the whole profile in one command: of two devices saving at once, the last one stays.
-- name: SaveProfile :one
INSERT INTO profile (account_id, roles, custom_roles, levels, work_modes, accepts_abroad, city, search_hours, updated_at)
VALUES (@account_id, @roles, @custom_roles, @levels, @work_modes, @accepts_abroad, @city, @search_hours, @updated_at)
ON CONFLICT (account_id) DO UPDATE SET
    roles = excluded.roles,
    custom_roles = excluded.custom_roles,
    levels = excluded.levels,
    work_modes = excluded.work_modes,
    accepts_abroad = excluded.accepts_abroad,
    city = excluded.city,
    search_hours = excluded.search_hours,
    updated_at = excluded.updated_at
RETURNING *;
