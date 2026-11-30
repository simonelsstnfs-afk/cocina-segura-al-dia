-- Hardening de seguridad para cocina compartida:
-- 1) Códigos de invitación largos criptográficos (10 caracteres alfanuméricos sin ambigüedad: XXXX-XXXX-XX)
-- 2) Límite de intentos en join_kitchen (máx. 5 fallos cada 15 min por usuario)
-- 3) RLS en kitchen_state con updated_by = auth.uid() + trigger de integridad para no-admins

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.generate_kitchen_invite_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = public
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

ALTER TABLE public.kitchens
  ALTER COLUMN invite_code SET DEFAULT public.generate_kitchen_invite_code();

CREATE TABLE IF NOT EXISTS public.kitchen_join_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now(),
  success boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS kitchen_join_attempts_user_time_idx
  ON public.kitchen_join_attempts (user_id, attempted_at DESC);

ALTER TABLE public.kitchen_join_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.kitchen_join_attempts FROM public, anon, authenticated;
GRANT ALL ON TABLE public.kitchen_join_attempts TO service_role;

CREATE OR REPLACE FUNCTION public.join_kitchen(_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _normalized text := replace(upper(trim(coalesce(_code, ''))), '-', '');
  _recent_failures int;
  _id uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT count(*) INTO _recent_failures
  FROM public.kitchen_join_attempts
  WHERE user_id = _uid
    AND success = false
    AND attempted_at >= now() - interval '15 minutes';

  IF _recent_failures >= 5 THEN
    RAISE EXCEPTION 'Demasiados intentos fallidos. Espera 15 minutos antes de volver a intentarlo.';
  END IF;

  IF length(_normalized) < 6 THEN
    INSERT INTO public.kitchen_join_attempts (user_id, success) VALUES (_uid, false);
    RAISE EXCEPTION 'Código no válido';
  END IF;

  SELECT id INTO _id
  FROM public.kitchens
  WHERE replace(upper(trim(invite_code)), '-', '') = _normalized;

  IF _id IS NULL THEN
    INSERT INTO public.kitchen_join_attempts (user_id, success) VALUES (_uid, false);
    RAISE EXCEPTION 'Código no válido';
  END IF;

  INSERT INTO public.kitchen_members (kitchen_id, user_id)
  VALUES (_id, _uid)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.kitchen_join_attempts (user_id, success) VALUES (_uid, true);
  RETURN _id;
END $$;

DROP POLICY IF EXISTS "Members update state" ON public.kitchen_state;
CREATE POLICY "Members update state" ON public.kitchen_state
  FOR UPDATE TO authenticated
  USING (kitchen_id IN (SELECT public.user_kitchen_ids()))
  WITH CHECK (
    kitchen_id IN (SELECT public.user_kitchen_ids())
    AND updated_by = auth.uid()
  );

CREATE OR REPLACE FUNCTION public.enforce_kitchen_state_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _created_by uuid;
  _old_len int;
  _new_len int;
  _i int;
BEGIN
  -- Las migraciones internas y procesos service_role no llevan auth.uid()
  IF _uid IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT created_by INTO _created_by
  FROM public.kitchens
  WHERE id = NEW.kitchen_id;

  IF _created_by IS NULL THEN
    RAISE EXCEPTION 'Cocina no encontrada';
  END IF;

  -- Solo el administrador creador puede alterar configuración de cocina, proveedores o reescribir histórico
  IF _uid <> _created_by THEN
    IF (NEW.draft->'kitchenConfig') IS DISTINCT FROM (OLD.draft->'kitchenConfig') THEN
      RAISE EXCEPTION 'Solo el jefe de cocina (admin) puede modificar la configuración de la cocina.';
    END IF;

    IF (NEW.draft->'suppliersState') IS DISTINCT FROM (OLD.draft->'suppliersState') THEN
      RAISE EXCEPTION 'Solo el jefe de cocina (admin) puede modificar proveedores y presupuestos.';
    END IF;

    IF NEW.history IS DISTINCT FROM OLD.history THEN
      IF jsonb_typeof(COALESCE(OLD.history, '[]'::jsonb)) <> 'array'
         OR jsonb_typeof(NEW.history) <> 'array' THEN
        RAISE EXCEPTION 'Formato de histórico no válido.';
      END IF;

      _old_len := jsonb_array_length(COALESCE(OLD.history, '[]'::jsonb));
      _new_len := jsonb_array_length(NEW.history);

      IF _new_len < _old_len THEN
        RAISE EXCEPTION 'Los partes firmados no pueden eliminarse.';
      END IF;

      FOR _i IN 0..(_old_len - 1) LOOP
        IF (NEW.history->_i) IS DISTINCT FROM (OLD.history->_i) THEN
          RAISE EXCEPTION 'Los partes firmados son inmutables (solo anexado).';
        END IF;
      END LOOP;
    END IF;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS enforce_kitchen_state_integrity_trg ON public.kitchen_state;
CREATE TRIGGER enforce_kitchen_state_integrity_trg
  BEFORE UPDATE ON public.kitchen_state
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_kitchen_state_integrity();
