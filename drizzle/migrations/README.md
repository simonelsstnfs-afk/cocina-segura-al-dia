# Drizzle Migrations

## Overview
SQL migrations defining the PostgreSQL `public` schema for shared kitchens, membership, synchronized kitchen state, and member access logs, including Row Level Security (RLS) policies, `SECURITY DEFINER` RPC functions, and Supabase Realtime publications.

## Interface
- `[0000_shared_kitchen.sql:public.kitchens]`: Table (`id`, `name`, `invite_code`, `created_by`, `created_at`) with `SELECT` granted to `authenticated` and `ALL` to `service_role`.
- `[0000_shared_kitchen.sql:public.kitchen_members]`: Table (`kitchen_id`, `user_id`, `created_at`) with primary key `(kitchen_id, user_id)` and index `kitchen_members_user_idx`.
- `[0000_shared_kitchen.sql:public.kitchen_state]`: Table (`kitchen_id`, `draft`, `history`, `schedule`, `updated_by`, `updated_at`) with `SELECT, UPDATE` granted to `authenticated` and `ALL` to `service_role`.
- `[0000_shared_kitchen.sql:public.user_kitchen_ids()]`: `STABLE SECURITY DEFINER` SQL function returning `SETOF uuid` of `kitchen_id`s where `user_id = auth.uid()`.
- `[0000_shared_kitchen.sql:public.create_kitchen(_name text)]`: `SECURITY DEFINER` PL/pgSQL function returning `uuid` for a newly created kitchen.
- `[0000_shared_kitchen.sql:public.join_kitchen(_code text)]`: `SECURITY DEFINER` PL/pgSQL function returning `uuid` after adding the caller to the matching kitchen.
- `[0000_shared_kitchen.sql:RLS]`: Policies `"Members read kitchens"`, `"Members read members"`, `"Members read state"`, and `"Members update state"`.
- `[0001_create_kitchen_access_logs.sql:public.kitchen_access_logs]`: Table (`id`, `kitchen_id`, `user_id`, `user_label`, `event_type`, `created_at`) with index `kitchen_access_logs_kitchen_created_idx` and `SELECT, INSERT` granted to `authenticated`, `ALL` to `service_role`.
- `[0001_create_kitchen_access_logs.sql:RLS]`: Policies `"Members log own kitchen access"` (`FOR INSERT TO authenticated`) and `"Only kitchen main admin reads access logs"` (`FOR SELECT TO authenticated`).
- `[0002_harden_kitchen_security.sql:public.generate_kitchen_invite_code()]`: Cryptographic (`gen_random_bytes`) 10-character unambiguous alphanumeric default `invite_code` generator (`XXXX-XXXX-XX`) replacing 6-char `md5` codes.
- `[0002_harden_kitchen_security.sql:public.kitchen_join_attempts]`: Rate-limiting table (`user_id`, `attempted_at`, `success`) with RLS enabled and no public/authenticated grants; enforces max 5 failed `join_kitchen` attempts per 15 minutes.
- `[0002_harden_kitchen_security.sql:public.enforce_kitchen_state_integrity()]`: `BEFORE UPDATE` trigger + tightened `"Members update state"` RLS (`updated_by = auth.uid()`) blocking non-admin updates to `draft->'kitchenConfig'` / `draft->'suppliersState'` and enforcing append-only `history`.

## Invariants
- `[0000_shared_kitchen.sql:RLS]` & `[0001_create_kitchen_access_logs.sql:public.kitchen_access_logs]`: Row Level Security is enabled on `public.kitchens`, `public.kitchen_members`, `public.kitchen_state`, and `public.kitchen_access_logs`; `EXECUTE` on `public.user_kitchen_ids()`, `public.create_kitchen(text)`, and `public.join_kitchen(text)` is revoked from `public` and `anon`.
- `[0000_shared_kitchen.sql:public.create_kitchen(_name text)]` & `[0000_shared_kitchen.sql:public.join_kitchen(_code text)]`: Both set `search_path = public` and require `auth.uid() IS NOT NULL` (raising `'not authenticated'` otherwise); `create_kitchen` coalesces empty/null `_name` to `'Cocina'`; `join_kitchen` normalizes `_code` with `upper(trim(_code))` and raises `'Código no válido'` if no matching kitchen exists.
- `[0001_create_kitchen_access_logs.sql:public.kitchen_access_logs]`: `event_type` is restricted by `CHECK (event_type IN ('entrada', 'salida'))`.
- `[0001_create_kitchen_access_logs.sql:RLS]`: Inserting into `public.kitchen_access_logs` requires `user_id = (SELECT auth.uid())` and `kitchen_id IN (SELECT public.user_kitchen_ids())`; reading `public.kitchen_access_logs` is restricted to `k.created_by = (SELECT auth.uid())`.
- `[0000_shared_kitchen.sql:public.kitchen_members]`, `[0000_shared_kitchen.sql:public.kitchen_state]`, `[0001_create_kitchen_access_logs.sql:public.kitchen_access_logs]`: Deleting a row from `public.kitchens` cascades (`ON DELETE CASCADE`) to `public.kitchen_members`, `public.kitchen_state`, and `public.kitchen_access_logs`.

## Side Effects
- `[0000_shared_kitchen.sql:public.kitchens]` & `[0001_create_kitchen_access_logs.sql:public.kitchen_access_logs]`: Applying these migrations creates tables, indexes, RLS policies, and `SECURITY DEFINER` functions in the `public` schema.
- `[0000_shared_kitchen.sql:supabase_realtime]` & `[0001_create_kitchen_access_logs.sql:supabase_realtime]`: `ALTER PUBLICATION supabase_realtime` adds `public.kitchen_state` and `public.kitchen_access_logs` to Realtime replication.
- `[0000_shared_kitchen.sql:public.create_kitchen(_name text)]` & `[0000_shared_kitchen.sql:public.join_kitchen(_code text)]`: Calling `public.create_kitchen(_name text)` inserts rows into `public.kitchens`, `public.kitchen_members`, and `public.kitchen_state`; calling `public.join_kitchen(_code text)` inserts into `public.kitchen_members` with `ON CONFLICT DO NOTHING`.

## Verification
- Run: `npm.cmd test`
