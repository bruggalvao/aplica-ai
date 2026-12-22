-- +goose Up
CREATE TABLE account (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    discord_id text NOT NULL UNIQUE,
    username text NOT NULL,
    display_name text NOT NULL,
    avatar text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE session (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    account_id uuid NOT NULL REFERENCES account ON DELETE CASCADE,
    token_hash bytea NOT NULL UNIQUE,
    user_agent text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);

CREATE INDEX session_account_id ON session (account_id);

-- +goose Down
DROP TABLE session;
DROP TABLE account;
