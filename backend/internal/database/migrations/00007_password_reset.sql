-- +goose Up
-- The link for a new password, made by the owner and sent by hand. One per account, and only its hash is kept.
CREATE TABLE password_reset (
    account_id uuid PRIMARY KEY REFERENCES account (id) ON DELETE CASCADE,
    token_hash bytea NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL
);

-- The hash of the last emergency code the owner used, so that it does not work a second time.
ALTER TABLE account ADD COLUMN emergency_code_used bytea;

-- +goose Down
-- A spent emergency code that is still configured works again after this.
DROP TABLE password_reset;

ALTER TABLE account DROP COLUMN emergency_code_used;
