import postgres from "postgres";

export type DbSql = postgres.Sql;

let _sql: DbSql | null = null;
let _schemaPromise: Promise<void> | null = null;

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env["DATABASE_URL"]?.trim());
}

/**
 * Unwraps accidentally double-encoded JSONB string scalars (up to 2 passes)
 * so legacy stringified JSONB values deserialize back into objects/arrays cleanly.
 */
export function unwrapJsonValue(raw: unknown): unknown {
  let current = raw;
  for (let pass = 0; pass < 2; pass += 1) {
    if (typeof current !== "string") break;
    const trimmed = current.trim();
    if (!trimmed || (trimmed[0] !== "{" && trimmed[0] !== "[" && trimmed[0] !== '"')) {
      break;
    }
    try {
      current = JSON.parse(trimmed);
    } catch {
      break;
    }
  }
  return current;
}

/**
 * Encodes a JS value as a PostgreSQL JSONB parameter (`OID 3802`) without double-stringifying.
 * Using `${JSON.stringify(x)}::jsonb` in `postgres@4.1.x` causes `postgres` to serialize the
 * string a second time into a JSONB scalar string. Always use `toJsonbParam(sql, x)`.
 */
export function toJsonbParam(sql: DbSql, value: unknown): postgres.Parameter {
  return sql.json((value ?? null) as postgres.JSONValue);
}

export function getSql(): DbSql {
  if (_sql) return _sql;
  const databaseUrl = process.env["DATABASE_URL"]?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL no está configurada en el entorno del servidor.");
  }
  _sql = postgres(databaseUrl, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {
      // Silence PostgreSQL IF NOT EXISTS notices in container logs
    },
  });
  return _sql;
}

export async function ensureSchema(): Promise<void> {
  if (!_schemaPromise) {
    _schemaPromise = applySchema(getSql()).catch((err) => {
      _schemaPromise = null;
      throw err;
    });
  }
  return _schemaPromise;
}

async function applySchema(sql: DbSql): Promise<void> {
  await sql.unsafe(`
    CREATE EXTENSION IF NOT EXISTS pgcrypto;

    CREATE OR REPLACE FUNCTION public.generate_kitchen_invite_code()
    RETURNS text
    LANGUAGE plpgsql
    VOLATILE
    AS $$
    DECLARE
      _alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      _bytes bytea := gen_random_bytes(10);
      _raw text := '';
      _i int;
    BEGIN
      FOR _i IN 0..9 LOOP
        _raw := _raw || substr(_alphabet, (get_byte(_bytes, _i) % length(_alphabet)) + 1, 1);
      END LOOP;
      RETURN substr(_raw, 1, 4) || '-' || substr(_raw, 5, 4) || '-' || substr(_raw, 9, 2);
    END $$;

    CREATE TABLE IF NOT EXISTS public.app_users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email text NOT NULL UNIQUE,
      full_name text NOT NULL,
      password_hash text NOT NULL,
      must_change_password boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    ALTER TABLE public.app_users
      ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

    ALTER TABLE public.app_users
      ADD COLUMN IF NOT EXISTS disabled boolean NOT NULL DEFAULT false;

    ALTER TABLE public.app_users
      ADD COLUMN IF NOT EXISTS temp_password_expires_at timestamptz;

    CREATE TABLE IF NOT EXISTS public.app_sessions (
      token_hash text PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL
    );

    ALTER TABLE public.app_sessions
      ADD COLUMN IF NOT EXISTS user_agent text;

    ALTER TABLE public.app_sessions
      ADD COLUMN IF NOT EXISTS ip_address text;

    ALTER TABLE public.app_sessions
      ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();

    CREATE TABLE IF NOT EXISTS public.admin_recovery_codes (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
      code_hash text NOT NULL,
      used_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS admin_recovery_codes_user_idx
      ON public.admin_recovery_codes (user_id);

    CREATE INDEX IF NOT EXISTS app_sessions_user_idx
      ON public.app_sessions (user_id);

    CREATE INDEX IF NOT EXISTS app_sessions_expires_idx
      ON public.app_sessions (expires_at);

    CREATE TABLE IF NOT EXISTS public.kitchens (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL DEFAULT 'Cocina Principal',
      invite_code text NOT NULL UNIQUE DEFAULT public.generate_kitchen_invite_code(),
      created_by uuid NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS public.kitchen_join_attempts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
      attempted_at timestamptz NOT NULL DEFAULT now(),
      success boolean NOT NULL DEFAULT false
    );

    CREATE INDEX IF NOT EXISTS kitchen_join_attempts_user_time_idx
      ON public.kitchen_join_attempts (user_id, attempted_at DESC);

    CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
      id bigserial PRIMARY KEY,
      action text NOT NULL,
      scope_key text NOT NULL,
      attempted_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS auth_rate_limits_lookup_idx
      ON public.auth_rate_limits (action, scope_key, attempted_at DESC);

    CREATE TABLE IF NOT EXISTS public.kitchen_members (
      kitchen_id uuid NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
      role text NOT NULL DEFAULT 'segundo' CHECK (role IN ('admin', 'segundo')),
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (kitchen_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS kitchen_members_user_idx
      ON public.kitchen_members (user_id, kitchen_id);

    CREATE TABLE IF NOT EXISTS public.kitchen_state (
      kitchen_id uuid PRIMARY KEY REFERENCES public.kitchens(id) ON DELETE CASCADE,
      draft jsonb NOT NULL DEFAULT '{}'::jsonb,
      history jsonb NOT NULL DEFAULT '[]'::jsonb,
      schedule jsonb NOT NULL DEFAULT '{}'::jsonb,
      updated_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS public.shift_records (
      id text PRIMARY KEY,
      kitchen_id uuid NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
      date_key date NOT NULL,
      signed_at timestamptz NOT NULL DEFAULT now(),
      turno text NOT NULL CHECK (turno IN ('manana', 'tarde', 'cierre')),
      signer_name text NOT NULL,
      account_label text,
      progress_label text NOT NULL,
      corrective_action text NOT NULL DEFAULT '',
      out_of_range jsonb NOT NULL DEFAULT '[]'::jsonb,
      photo_path text,
      photo_name text,
      payload jsonb NOT NULL DEFAULT '{}'::jsonb
    );

    CREATE INDEX IF NOT EXISTS shift_records_kitchen_date_idx
      ON public.shift_records (kitchen_id, date_key DESC, signed_at DESC);

    CREATE TABLE IF NOT EXISTS public.daily_records (
      kitchen_id uuid NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
      date_key date NOT NULL,
      has_activity boolean NOT NULL DEFAULT false,
      progress_percent integer NOT NULL DEFAULT 0,
      out_of_range jsonb NOT NULL DEFAULT '[]'::jsonb,
      payload jsonb NOT NULL DEFAULT '{}'::jsonb,
      updated_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (kitchen_id, date_key)
    );

    CREATE INDEX IF NOT EXISTS daily_records_kitchen_date_idx
      ON public.daily_records (kitchen_id, date_key DESC);

    CREATE TABLE IF NOT EXISTS public.kitchen_access_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      kitchen_id uuid NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
      user_label text NOT NULL,
      event_type text NOT NULL CHECK (event_type IN ('entrada', 'salida')),
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS kitchen_access_logs_kitchen_created_idx
      ON public.kitchen_access_logs (kitchen_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS public.push_subscriptions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      kitchen_id uuid NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
      chef_role text CHECK (chef_role IN ('jefe', 'segundo')),
      endpoint text NOT NULL UNIQUE,
      p256dh text NOT NULL,
      auth text NOT NULL,
      user_agent text,
      enabled boolean NOT NULL DEFAULT true,
      critical_only boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    ALTER TABLE public.push_subscriptions
      ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT true;

    ALTER TABLE public.push_subscriptions
      ADD COLUMN IF NOT EXISTS critical_only boolean NOT NULL DEFAULT false;

    CREATE INDEX IF NOT EXISTS push_subscriptions_kitchen_idx
      ON public.push_subscriptions (kitchen_id, user_id);

    CREATE TABLE IF NOT EXISTS public.push_delivery_log (
      dedup_key text PRIMARY KEY,
      kitchen_id uuid NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
      sent_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS push_delivery_log_kitchen_idx
      ON public.push_delivery_log (kitchen_id, sent_at);

    CREATE TABLE IF NOT EXISTS public.dev_telemetry_events (
      id bigserial PRIMARY KEY,
      created_at timestamptz NOT NULL DEFAULT now(),
      source text NOT NULL CHECK (source IN ('client', 'server')),
      level text NOT NULL CHECK (level IN ('error', 'warn', 'info')),
      category text NOT NULL,
      fingerprint text NOT NULL,
      message text NOT NULL,
      stack text,
      route text,
      method text,
      status_code integer,
      duration_ms integer,
      user_id uuid,
      app_version text,
      user_agent text,
      online boolean,
      standalone boolean,
      viewport text,
      meta jsonb NOT NULL DEFAULT '{}'::jsonb
    );

    CREATE INDEX IF NOT EXISTS dev_telemetry_events_created_idx
      ON public.dev_telemetry_events (created_at DESC);

    CREATE INDEX IF NOT EXISTS dev_telemetry_events_fingerprint_idx
      ON public.dev_telemetry_events (fingerprint, created_at DESC);

    CREATE INDEX IF NOT EXISTS dev_telemetry_events_source_level_idx
      ON public.dev_telemetry_events (source, level, created_at DESC);

    -- Recover any JSONB rows that were accidentally stored as JSON string scalars
    UPDATE public.kitchen_state
    SET draft = (draft #>> '{}')::jsonb
    WHERE jsonb_typeof(draft) = 'string'
      AND left(btrim(draft #>> '{}'), 1) = '{';

    UPDATE public.kitchen_state
    SET history = (history #>> '{}')::jsonb
    WHERE jsonb_typeof(history) = 'string'
      AND left(btrim(history #>> '{}'), 1) = '[';

    UPDATE public.kitchen_state
    SET schedule = (schedule #>> '{}')::jsonb
    WHERE jsonb_typeof(schedule) = 'string'
      AND left(btrim(schedule #>> '{}'), 1) = '{';

    UPDATE public.shift_records
    SET out_of_range = (out_of_range #>> '{}')::jsonb
    WHERE jsonb_typeof(out_of_range) = 'string'
      AND left(btrim(out_of_range #>> '{}'), 1) = '[';

    UPDATE public.shift_records
    SET payload = (payload #>> '{}')::jsonb
    WHERE jsonb_typeof(payload) = 'string'
      AND left(btrim(payload #>> '{}'), 1) = '{';

    UPDATE public.daily_records
    SET out_of_range = (out_of_range #>> '{}')::jsonb
    WHERE jsonb_typeof(out_of_range) = 'string'
      AND left(btrim(out_of_range #>> '{}'), 1) = '[';

    UPDATE public.daily_records
    SET payload = (payload #>> '{}')::jsonb
    WHERE jsonb_typeof(payload) = 'string'
      AND left(btrim(payload #>> '{}'), 1) = '{';
  `);
}
