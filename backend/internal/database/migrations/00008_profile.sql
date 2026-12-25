-- +goose Up
-- What each person looks for. The roles are ids of the list in internal/profile/roles.json, and the hours are in Brasília time.
CREATE TABLE profile (
    account_id uuid PRIMARY KEY REFERENCES account ON DELETE CASCADE,
    roles text[] NOT NULL,
    custom_roles text[] NOT NULL,
    levels text[] NOT NULL CHECK (cardinality(levels) > 0 AND levels <@ ARRAY['junior', 'pleno', 'senior']),
    work_modes text[] NOT NULL CHECK (cardinality(work_modes) > 0 AND work_modes <@ ARRAY['remoto', 'hibrido', 'presencial']),
    accepts_abroad boolean NOT NULL,
    city text NOT NULL,
    search_hours smallint[] NOT NULL CHECK (cardinality(search_hours) BETWEEN 1 AND 2 AND 0 <= ALL (search_hours) AND 23 >= ALL (search_hours)),
    updated_at timestamptz NOT NULL,
    CHECK (cardinality(roles) + cardinality(custom_roles) BETWEEN 1 AND 10)
);

-- +goose Down
-- Deletes what every person saved in the profile.
DROP TABLE profile;
