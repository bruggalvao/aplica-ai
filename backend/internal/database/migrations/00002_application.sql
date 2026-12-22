-- +goose Up
CREATE TABLE application (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    account_id uuid NOT NULL REFERENCES account ON DELETE CASCADE,
    idempotency_key text NOT NULL,
    company text NOT NULL,
    role text NOT NULL,
    platform text NOT NULL CHECK (platform IN ('LinkedIn', 'Gupy', 'Ashby', 'Greenhouse', 'Lever')),
    notes text NOT NULL DEFAULT '',
    archived boolean NOT NULL DEFAULT false,
    search_text text NOT NULL,
    sent_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    UNIQUE (account_id, idempotency_key)
);

-- The included columns let the count of a whole account skip the table.
CREATE INDEX application_newest_first ON application (account_id, sent_at DESC, id DESC) INCLUDE (archived, platform);

-- The current stage is the last row here. It has no column of its own, so the two can never disagree.
CREATE TABLE application_stage (
    application_id uuid NOT NULL REFERENCES application ON DELETE CASCADE,
    position integer NOT NULL,
    stage text NOT NULL CHECK (stage IN ('enviada', 'triagem', 'tecnica', 'final', 'oferta', 'recusada')),
    entered_at timestamptz NOT NULL,
    PRIMARY KEY (application_id, position)
);

-- +goose Down
DROP TABLE application_stage;
DROP TABLE application;
