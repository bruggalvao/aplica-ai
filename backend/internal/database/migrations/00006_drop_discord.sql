-- +goose Up
-- Only email and password log in now. An account without email is out of reach, so it goes, with everything it owns.
DELETE FROM account WHERE email IS NULL;
-- An account with email and no password stops the migration here, for a person to look: it is not ours to delete.
ALTER TABLE account
    DROP CONSTRAINT account_can_log_in,
    DROP COLUMN discord_id,
    DROP COLUMN username,
    DROP COLUMN display_name,
    DROP COLUMN avatar,
    ALTER COLUMN email SET NOT NULL,
    ALTER COLUMN password_hash SET NOT NULL;

-- +goose Down
-- The columns come back empty, and the deleted accounts do not come back.
ALTER TABLE account
    ADD COLUMN discord_id text UNIQUE,
    ADD COLUMN username text,
    ADD COLUMN display_name text,
    ADD COLUMN avatar text,
    ALTER COLUMN email DROP NOT NULL,
    ALTER COLUMN password_hash DROP NOT NULL,
    ADD CONSTRAINT account_can_log_in
        CHECK (discord_id IS NOT NULL OR (email IS NOT NULL AND password_hash IS NOT NULL));
