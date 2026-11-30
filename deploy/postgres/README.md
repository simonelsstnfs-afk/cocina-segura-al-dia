# Postgres VPS Bootstrap & Standalone Schema

## Overview
PostgreSQL initialization and standalone schema draft for self-hosted VPS deployments of Cocina Segura al Día, decoupled from Supabase `auth.uid()` and `supabase_realtime`.

## Interface
- `[00_init_vps_db.sql:appcc_user]` — Database role with `LOGIN` privilege.
- `[00_init_vps_db.sql:cocina_appcc]` — PostgreSQL database owned by `appcc_user`.
- `[00_init_vps_db.sql:pgcrypto]` / `[01_standalone_schema_draft.sql:pgcrypto]` — `pgcrypto` extension.
- `[01_standalone_schema_draft.sql:app_users]` — Table `public.app_users` (`id` PK, `email` UNIQUE, `full_name`, `password_hash`, `created_at`).
- `[01_standalone_schema_draft.sql:kitchens]` — Table `public.kitchens` (`id` PK, `name`, `invite_code` UNIQUE, `created_by` FK to `app_users`, `created_at`).
- `[01_standalone_schema_draft.sql:kitchen_members]` — Table `public.kitchen_members` (composite PK `(kitchen_id, user_id)`, `role`, `created_at`) and index `kitchen_members_user_idx`.
- `[01_standalone_schema_draft.sql:kitchen_state]` — Table `public.kitchen_state` (`kitchen_id` PK/FK, `draft` jsonb, `history` jsonb, `schedule` jsonb, `updated_by` FK, `updated_at`).
- `[01_standalone_schema_draft.sql:shift_records]` — Table `public.shift_records` (`id` PK, `kitchen_id` FK, `date_key`, `signed_at`, `turno`, `signer_name`, `account_label`, `progress_label`, `corrective_action`, `out_of_range` jsonb, `photo_path`, `photo_name`, `payload` jsonb) and index `shift_records_kitchen_date_idx`.
- `[01_standalone_schema_draft.sql:kitchen_access_logs]` — Table `public.kitchen_access_logs` (`id` PK, `kitchen_id` FK, `user_id` FK, `user_label`, `event_type`, `created_at`) and index `kitchen_access_logs_kitchen_created_idx`.
- `[01_standalone_schema_draft.sql:push_subscriptions]` — Table `public.push_subscriptions` (`id` PK, `kitchen_id` FK, `user_id` FK, `chef_role`, `endpoint` UNIQUE, `p256dh`, `auth`, `user_agent`, `created_at`, `updated_at`) and index `push_subscriptions_kitchen_idx`.

## Invariants
- `[01_standalone_schema_draft.sql:app_users]` — `email` is `NOT NULL` and `UNIQUE`.
- `[01_standalone_schema_draft.sql:kitchens]` — `invite_code` is `NOT NULL` and `UNIQUE` (defaults to 6-char uppercase `md5(random()::text)` prefix); `created_by` enforces `ON DELETE RESTRICT` against `public.app_users(id)`.
- `[01_standalone_schema_draft.sql:kitchen_members]` — Composite PK `(kitchen_id, user_id)`; `role` defaults to `'segundo'` with `CHECK (role IN ('admin', 'segundo'))`; cascades on delete from `kitchens` and `app_users`.
- `[01_standalone_schema_draft.sql:kitchen_state]` — 1:1 per kitchen via `kitchen_id` PK with `ON DELETE CASCADE` from `kitchens`; `updated_by` uses `ON DELETE SET NULL` against `app_users`.
- `[01_standalone_schema_draft.sql:shift_records]` — `turno` is `NOT NULL` with `CHECK (turno IN ('manana', 'tarde', 'cierre'))`; cascades on delete from `kitchens`.
- `[01_standalone_schema_draft.sql:kitchen_access_logs]` — `event_type` is `NOT NULL` with `CHECK (event_type IN ('entrada', 'salida'))`; cascades on delete from `kitchens` and `app_users`.
- `[01_standalone_schema_draft.sql:push_subscriptions]` — `chef_role` is nullable with `CHECK (chef_role IN ('jefe', 'segundo'))`; `endpoint` is `NOT NULL` and `UNIQUE`; cascades on delete from `kitchens` and `app_users`.
- `[01_standalone_schema_draft.sql:app_users]` — No RLS policies, triggers, or custom SQL functions are defined in either file.

## Side Effects
- `[00_init_vps_db.sql:appcc_user]` — Conditionally creates role `appcc_user` in `pg_catalog.pg_roles` and grants `ALL PRIVILEGES` on database `cocina_appcc` plus `USAGE, CREATE` on schema `public`.
- `[00_init_vps_db.sql:cocina_appcc]` — Creates database `cocina_appcc` owned by `appcc_user` and switches the `psql` session via `\connect cocina_appcc`.
- `[00_init_vps_db.sql:pgcrypto]` / `[01_standalone_schema_draft.sql:pgcrypto]` — Installs `pgcrypto` extension and creates 7 tables and 4 indexes in schema `public` if not exists.

## Verification
- Run: `npm.cmd test`
