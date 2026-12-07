-- Roadside Assistance: requests and drivers (standards/coding.md CODE-11).
-- Never edit this file after it merges; add 002_... instead. Safe to run twice.

CREATE TABLE IF NOT EXISTS requests (
    id         text        PRIMARY KEY,
    member     text        NOT NULL,
    status     text        NOT NULL,
    created_at timestamptz NOT NULL,
    data       jsonb       NOT NULL     -- the full request document the API returns
);
CREATE INDEX IF NOT EXISTS requests_member_idx ON requests (member, created_at DESC);

CREATE TABLE IF NOT EXISTS drivers (
    driver_name text  PRIMARY KEY,
    data        jsonb NOT NULL
);
