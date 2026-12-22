-- +goose Up
-- One row for each password attempt that did not work, or has not yet. It has no link to account, because an email
-- without an account is counted the same way.
CREATE TABLE login_failure (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- SHA-256 of the normalized email, so the table never holds it in the clear.
    email_hash bytea NOT NULL,
    failed_at timestamptz NOT NULL
);

CREATE INDEX login_failure_email_hash ON login_failure (email_hash);
CREATE INDEX login_failure_failed_at ON login_failure (failed_at);

-- +goose Down
DROP TABLE login_failure;
