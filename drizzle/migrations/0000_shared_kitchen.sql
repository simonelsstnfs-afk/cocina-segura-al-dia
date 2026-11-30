CREATE TABLE public.kitchens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT 'Cocina',
  invite_code text NOT NULL UNIQUE DEFAULT upper(substr(md5(random()::text), 1, 6)),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.kitchens TO authenticated;
GRANT ALL ON public.kitchens TO service_role;
ALTER TABLE public.kitchens ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.kitchen_members (
  kitchen_id uuid NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kitchen_id, user_id)
);
CREATE INDEX kitchen_members_user_idx ON public.kitchen_members (user_id, kitchen_id);
GRANT SELECT ON public.kitchen_members TO authenticated;
GRANT ALL ON public.kitchen_members TO service_role;
ALTER TABLE public.kitchen_members ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.kitchen_state (
  kitchen_id uuid PRIMARY KEY REFERENCES public.kitchens(id) ON DELETE CASCADE,
  draft jsonb NOT NULL DEFAULT '{}'::jsonb,
  history jsonb NOT NULL DEFAULT '[]'::jsonb,
  schedule jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.kitchen_state TO authenticated;
GRANT ALL ON public.kitchen_state TO service_role;
ALTER TABLE public.kitchen_state ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.user_kitchen_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT kitchen_id FROM public.kitchen_members WHERE user_id = auth.uid()
$$;
REVOKE EXECUTE ON FUNCTION public.user_kitchen_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.user_kitchen_ids() TO authenticated, service_role;

CREATE POLICY "Members read kitchens" ON public.kitchens FOR SELECT TO authenticated
  USING (id IN (SELECT public.user_kitchen_ids()));
CREATE POLICY "Members read members" ON public.kitchen_members FOR SELECT TO authenticated
  USING (kitchen_id IN (SELECT public.user_kitchen_ids()));
CREATE POLICY "Members read state" ON public.kitchen_state FOR SELECT TO authenticated
  USING (kitchen_id IN (SELECT public.user_kitchen_ids()));
CREATE POLICY "Members update state" ON public.kitchen_state FOR UPDATE TO authenticated
  USING (kitchen_id IN (SELECT public.user_kitchen_ids()))
  WITH CHECK (kitchen_id IN (SELECT public.user_kitchen_ids()));

CREATE OR REPLACE FUNCTION public.create_kitchen(_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  INSERT INTO public.kitchens (name, created_by) VALUES (coalesce(nullif(trim(_name), ''), 'Cocina'), auth.uid()) RETURNING id INTO _id;
  INSERT INTO public.kitchen_members (kitchen_id, user_id) VALUES (_id, auth.uid());
  INSERT INTO public.kitchen_state (kitchen_id, updated_by) VALUES (_id, auth.uid());
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.join_kitchen(_code text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT id INTO _id FROM public.kitchens WHERE invite_code = upper(trim(_code));
  IF _id IS NULL THEN RAISE EXCEPTION 'Código no válido'; END IF;
  INSERT INTO public.kitchen_members (kitchen_id, user_id) VALUES (_id, auth.uid()) ON CONFLICT DO NOTHING;
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.create_kitchen(text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.join_kitchen(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_kitchen(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_kitchen(text) TO authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.kitchen_state;