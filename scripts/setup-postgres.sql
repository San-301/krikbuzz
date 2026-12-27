-- Creates the krikbuzz role and the krikbuzz + krikbuzz_test databases.
-- Run it with psql as the PostgreSQL superuser:
--
--   psql -h 127.0.0.1 -p 5432 -U postgres -d postgres ^
--        -v app_password=YOUR_PASSWORD -f scripts/setup-postgres.sql
--
-- It is safe to run again: the role password is reset, and existing databases stay as they are.
-- Use the same password in DATABASE_URL in .env.

\set ON_ERROR_STOP on

SELECT format('CREATE ROLE krikbuzz LOGIN PASSWORD %L', :'app_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'krikbuzz')\gexec

SELECT format('ALTER ROLE krikbuzz WITH LOGIN PASSWORD %L', :'app_password')\gexec

SELECT 'CREATE DATABASE krikbuzz OWNER krikbuzz'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'krikbuzz')\gexec

SELECT 'CREATE DATABASE krikbuzz_test OWNER krikbuzz'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'krikbuzz_test')\gexec
