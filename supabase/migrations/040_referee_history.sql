BEGIN;
-- Raw labels are not identities. Do not join them to referees by name.
CREATE TABLE public.referee_history (
  match_no text NOT NULL,
  role smallint NOT NULL CHECK (role IN (1,2)),
  local_date date NOT NULL CHECK (local_date < date '2014-01-01'),
  tournament_name text NOT NULL,
  referee_name text NOT NULL,
  federation text,
  PRIMARY KEY (match_no,role)
);
CREATE INDEX referee_history_date ON public.referee_history(local_date);
CREATE TABLE public.referee_history_marks (
  account uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  match_no text NOT NULL,
  role smallint NOT NULL,
  PRIMARY KEY (account,match_no,role),
  FOREIGN KEY (match_no,role) REFERENCES public.referee_history(match_no,role)
);
ALTER TABLE public.referee_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referee_history_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referee_history,public.referee_history_marks FROM public,anon,authenticated;
GRANT SELECT ON public.referee_history TO authenticated;
GRANT SELECT,DELETE ON public.referee_history_marks TO authenticated;
GRANT INSERT (match_no,role) ON public.referee_history_marks TO authenticated;
CREATE POLICY history_read ON public.referee_history FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY own_marks ON public.referee_history_marks FOR ALL TO authenticated
  USING (account=(SELECT auth.uid())) WITH CHECK (account=(SELECT auth.uid()));

INSERT INTO public.referee_history(match_no,role,local_date,tournament_name,referee_name,federation)
SELECT m.no, a.role, m.local_date, coalesce(t.name,'VIS '||m.tournament_no),trim(a.label),a.fed
FROM public.matches m
LEFT JOIN public.tournaments t ON t.vis_tournament_no::text=m.tournament_no
CROSS JOIN LATERAL (VALUES
  (1,m.no_referee1,m.referee1_name,m.referee1_federation_code),
  (2,m.no_referee2,m.referee2_name,m.referee2_federation_code)
) a(role,id,label,fed)
WHERE m.local_date < date '2014-01-01' AND nullif(a.id,'') IS NULL AND trim(a.label)<>''
ON CONFLICT DO NOTHING;
COMMIT;
