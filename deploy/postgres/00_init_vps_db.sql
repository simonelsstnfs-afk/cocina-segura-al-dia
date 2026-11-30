-- Ejecutar una única vez como superusuario (postgres) en el PostgreSQL existente de tu VPS Hostinger.
-- Sustituye 'CAMBIAR_POR_CONTRASENA_SEGURA' antes de ejecutar.

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'appcc_user') THEN
    CREATE ROLE appcc_user WITH LOGIN PASSWORD 'CAMBIAR_POR_CONTRASENA_SEGURA';
  END IF;
END
$$;

CREATE DATABASE cocina_appcc OWNER appcc_user;

\connect cocina_appcc

CREATE EXTENSION IF NOT EXISTS pgcrypto;
GRANT ALL PRIVILEGES ON DATABASE cocina_appcc TO appcc_user;
GRANT USAGE, CREATE ON SCHEMA public TO appcc_user;
