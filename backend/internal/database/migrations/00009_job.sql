-- +goose Up
-- A job is stored once for everyone (ADR 0012). Empty columns are what the source did not say.
CREATE TABLE job (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    external_id text NOT NULL UNIQUE,
    source text NOT NULL,
    title text NOT NULL,
    company text NOT NULL,
    url text NOT NULL CHECK (url ~* '^https?://'),
    description text NOT NULL DEFAULT '',
    level text CHECK (level IN ('junior', 'pleno', 'senior')),
    work_mode text CHECK (work_mode IN ('remoto', 'hibrido', 'presencial')),
    city text,
    abroad boolean NOT NULL DEFAULT false,
    salary text,
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- One row for each person who received the job. Without it, the job does not exist for that person.
CREATE TABLE account_job (
    account_id uuid NOT NULL REFERENCES account ON DELETE CASCADE,
    job_id uuid NOT NULL REFERENCES job ON DELETE CASCADE,
    found_at timestamptz NOT NULL DEFAULT now(),
    seen_at timestamptz,
    favorite boolean NOT NULL DEFAULT false,
    discarded_at timestamptz,
    rating smallint CHECK (rating BETWEEN 1 AND 10),
    PRIMARY KEY (account_id, job_id)
);
CREATE INDEX account_job_newest_first ON account_job (account_id, found_at DESC, job_id DESC) WHERE discarded_at IS NULL;
CREATE INDEX account_job_by_job ON account_job (job_id);

-- +goose Down
-- Deletes every job and what each person marked on them.
DROP TABLE account_job;
DROP TABLE job;
