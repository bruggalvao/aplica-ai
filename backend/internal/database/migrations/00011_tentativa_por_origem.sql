-- +goose Up
-- One row for each attempt of an origin that did not work, or has not yet. It has no link to account: it is about the
-- network the request came from, not about a person.
CREATE TABLE origin_attempt (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- Each one has a limit of its own: logging in, invites and new password links.
    scope text NOT NULL CHECK (scope IN ('login', 'convite', 'senha')),
    -- SHA-256 of the scope and the address, so the table never holds it in the clear. It is not anonymous: whoever
    -- has the table can try every address.
    origin_hash bytea NOT NULL,
    created_at timestamptz NOT NULL
);

CREATE INDEX origin_attempt_origin ON origin_attempt (scope, origin_hash, created_at);
CREATE INDEX origin_attempt_created_at ON origin_attempt (created_at);

-- +goose Down
DROP TABLE origin_attempt;
