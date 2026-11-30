CREATE TABLE public.kitchen_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kitchen_id uuid NOT NULL REFERENCES public.kitchens(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  user_label text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('entrada', 'salida')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX kitchen_access_logs_kitchen_created_idx
  ON public.kitchen_access_logs (kitchen_id, created_at DESC);

GRANT SELECT, INSERT ON public.kitchen_access_logs TO authenticated;
GRANT ALL ON public.kitchen_access_logs TO service_role;

ALTER TABLE public.kitchen_access_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members log own kitchen access"
  ON public.kitchen_access_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND kitchen_id IN (SELECT public.user_kitchen_ids())
  );

CREATE POLICY "Only kitchen main admin reads access logs"
  ON public.kitchen_access_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.kitchens k
      WHERE k.id = kitchen_id
        AND k.created_by = (SELECT auth.uid())
    )
  );

ALTER PUBLICATION supabase_realtime ADD TABLE public.kitchen_access_logs;