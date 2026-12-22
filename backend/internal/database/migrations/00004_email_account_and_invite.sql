-- +goose Up
-- Accounts made from an invite have no Discord profile. The Discord columns stay until that login is removed.
ALTER TABLE account
    ALTER COLUMN discord_id DROP NOT NULL,
    ALTER COLUMN username DROP NOT NULL,
    ALTER COLUMN display_name DROP NOT NULL,
    ADD COLUMN email text UNIQUE,
    ADD COLUMN password_hash text,
    ADD COLUMN owner boolean NOT NULL DEFAULT false,
    ADD COLUMN blocked_at timestamptz,
    ADD CONSTRAINT account_can_log_in
        CHECK (discord_id IS NOT NULL OR (email IS NOT NULL AND password_hash IS NOT NULL));

CREATE UNIQUE INDEX account_one_owner ON account (owner) WHERE owner;

-- A row exists only while the invite is pending: using or cancelling it deletes the row.
CREATE TABLE invite (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    email text NOT NULL UNIQUE,
    token_hash bytea NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);

-- +goose Down
-- With an account that has no Discord, SET NOT NULL fails and nothing is undone: a migration never deletes people.
DROP TABLE invite;
DROP INDEX account_one_owner;
ALTER TABLE account
    DROP CONSTRAINT account_can_log_in,
    DROP COLUMN email,
    DROP COLUMN password_hash,
    DROP COLUMN owner,
    DROP COLUMN blocked_at,
    ALTER COLUMN discord_id SET NOT NULL,
    ALTER COLUMN username SET NOT NULL,
    ALTER COLUMN display_name SET NOT NULL;
