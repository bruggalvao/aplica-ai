-- +goose Up
-- An application to a job keeps its own copy of it, because the job may change or leave (ADR 0012).
-- The new columns stay empty in the ones created by hand, and job_id alone empties when the job leaves.
ALTER TABLE application
    DROP CONSTRAINT application_platform_check,
    ADD COLUMN job_id uuid REFERENCES job ON DELETE SET NULL,
    ADD COLUMN job_url text,
    ADD COLUMN job_description text,
    ADD COLUMN job_level text,
    ADD COLUMN job_work_mode text,
    ADD COLUMN job_city text,
    ADD COLUMN job_abroad boolean,
    ADD COLUMN job_salary text,
    ADD UNIQUE (account_id, job_id);

ALTER TABLE application_stage
    DROP CONSTRAINT application_stage_stage_check,
    ADD CHECK (stage IN ('enviada', 'entrevista', 'triagem', 'tecnica', 'final', 'oferta', 'recusada'));

-- +goose Down
-- Every application stays, but the copies of the jobs are lost. NOT VALID accepts the sources and stages already saved.
-- A new key frees the job, so that the person can apply to it again after another Up.
UPDATE application SET idempotency_key = 'desfeita: ' || id WHERE job_url IS NOT NULL;

ALTER TABLE application_stage
    DROP CONSTRAINT application_stage_stage_check,
    ADD CHECK (stage IN ('enviada', 'triagem', 'tecnica', 'final', 'oferta', 'recusada')) NOT VALID;

ALTER TABLE application
    DROP COLUMN job_id,
    DROP COLUMN job_url,
    DROP COLUMN job_description,
    DROP COLUMN job_level,
    DROP COLUMN job_work_mode,
    DROP COLUMN job_city,
    DROP COLUMN job_abroad,
    DROP COLUMN job_salary,
    ADD CHECK (platform IN ('LinkedIn', 'Gupy', 'Ashby', 'Greenhouse', 'Lever')) NOT VALID;
