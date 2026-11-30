# Drizzle

## Overview
Database schema and SQL migration definitions for the Supabase/PostgreSQL backend (`public.kitchens`, `public.kitchen_members`, `public.kitchen_state`, and `public.kitchen_access_logs`).

## Interface
- `[schema.ts:module]`: Auto-generated placeholder file (intentionally left blank; exports no symbols).
- [Migrations](./migrations/README.md): SQL migration scripts defining tables (`[migrations/0000_shared_kitchen.sql:public.kitchens]`, `[migrations/0000_shared_kitchen.sql:public.kitchen_members]`, `[migrations/0000_shared_kitchen.sql:public.kitchen_state]`, `[migrations/0001_create_kitchen_access_logs.sql:public.kitchen_access_logs]`), indexes, RLS policies, `SECURITY DEFINER` RPC functions (`[migrations/0000_shared_kitchen.sql:public.user_kitchen_ids()]`, `[migrations/0000_shared_kitchen.sql:public.create_kitchen(_name text)]`, `[migrations/0000_shared_kitchen.sql:public.join_kitchen(_code text)]`), and Realtime publications.

## Invariants
- `[schema.ts:module]`: Auto-generated placeholder file; must not be edited manually; database schema changes are governed by the SQL migrations in `./migrations/README.md`.
- `[migrations/0000_shared_kitchen.sql:RLS]` & `[migrations/0001_create_kitchen_access_logs.sql:public.kitchen_access_logs]`: All RLS, cascading foreign-key (`ON DELETE CASCADE`), and authentication (`auth.uid()`) invariants are enforced at the database layer by `./migrations/README.md`.

## Side Effects
- `[schema.ts:module]`: Has no runtime side effects.
- `[migrations/0000_shared_kitchen.sql:supabase_realtime]` & `[migrations/0001_create_kitchen_access_logs.sql:supabase_realtime]`: Applying `./migrations/README.md` mutates the PostgreSQL `public` schema and `supabase_realtime` publication.

## Verification
- Run: `npm.cmd test`
