-- +goose Up
-- Lets an interview point at its application and account together, so the two can never differ.
ALTER TABLE application ADD CONSTRAINT application_id_account_id_key UNIQUE (id, account_id);

CREATE TABLE interview (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    account_id uuid NOT NULL REFERENCES account ON DELETE CASCADE,
    application_id uuid NOT NULL,
    idempotency_key text NOT NULL,
    -- Summary of the request that created it, which a retry with the same key must repeat.
    request_hash bytea NOT NULL,
    title text NOT NULL,
    starts_at timestamptz NOT NULL,
    -- The period query relies on the longest interview: change it there too.
    minutes integer NOT NULL CHECK (minutes BETWEEN 5 AND 480),
    time_zone text NOT NULL,
    cancelled boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL,
    UNIQUE (account_id, idempotency_key),
    FOREIGN KEY (application_id, account_id) REFERENCES application (id, account_id) ON DELETE CASCADE
);

-- The included columns let the period count skip the table.
CREATE INDEX interview_by_start ON interview (account_id, starts_at, id) INCLUDE (minutes, cancelled);
CREATE INDEX interview_by_application ON interview (application_id, starts_at, id);

-- +goose Down
DROP TABLE interview;
ALTER TABLE application DROP CONSTRAINT application_id_account_id_key;
