begin;
select pg_advisory_xact_lock(91);
alter table public.referee_match_log add column team_cup boolean not null default false;

CREATE OR REPLACE FUNCTION public.match_phase(p_round TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_round IS NULL OR btrim(p_round) = '' THEN NULL

    -- Verified VIS aliases and consolation brackets.
    WHEN upper(btrim(p_round)) IN ('FINAL','FINALS') THEN 'Finale'
    WHEN upper(btrim(p_round)) = 'QF' THEN 'Quarti'
    WHEN upper(p_round) LIKE 'EIGHTH FINAL %' THEN 'Ottavi'
    WHEN upper(p_round) IN ('QUARTERFINALS LOSER','QUARTERFINALS CONSOLATIONS',
                            'ROUND OF 16 LOSER') THEN 'Piazzamento'

    -- === ESCLUSIONI, PRIMA DI TUTTO =========================================
    -- Tabelloni di piazzamento: hanno i nomi delle fasi vere ma non lo sono.
    WHEN upper(p_round) LIKE '%FOR PLACE%'        THEN 'Piazzamento'
    WHEN upper(p_round) LIKE 'LOSER %'            THEN 'Piazzamento'
    WHEN upper(p_round) LIKE '%LOSER ARE RANKED%' THEN 'Piazzamento'
    WHEN upper(p_round) LIKE 'MATCH FOR %'        THEN 'Piazzamento'
    -- "Final 5th/7th/9th/11st/13th Place": finali di piazzamento. Si escludono
    -- elencando le uniche due che contano, invece di inseguire i numeri.
    --
    -- Il confronto e' una REGEX e non un LIKE per un motivo che il test ha
    -- trovato prima di me: **"Final 11st Place" CONTIENE "1st Place"**. Con
    -- `NOT LIKE '%1ST PLACE%'` quella riga sfuggiva all'esclusione e finiva
    -- fra le finali vere. `(^|[^0-9])` pretende che prima dell'1 non ci sia
    -- un'altra cifra.
    WHEN p_round ~* 'final.*place'
     AND p_round !~* '(^|[^0-9])1st place'
     AND p_round !~* '(^|[^0-9])3rd place'
     AND p_round !~* '2nd - 3rd'                  THEN 'Piazzamento'

    -- === LE FASI VERE =======================================================
    WHEN p_round ~* '(^|[^0-9])1st place'     THEN 'Finale'
    WHEN upper(p_round) LIKE 'GOLD MEDAL%'    THEN 'Finale'
    WHEN p_round ~* '(^|[^0-9])3rd place'     THEN 'Finale 3o posto'
    WHEN upper(p_round) LIKE '%2ND - 3RD%'    THEN 'Finale 3o posto'
    WHEN upper(p_round) LIKE 'BRONZE MEDAL%'  THEN 'Finale 3o posto'
    WHEN upper(p_round) LIKE '%SEMIFINAL%'    THEN 'Semifinale'
    WHEN upper(p_round) LIKE '%SEMI-FINAL%'   THEN 'Semifinale'
    WHEN upper(p_round) LIKE '%QUARTERFINAL%' THEN 'Quarti'
    WHEN upper(p_round) LIKE 'ROUND OF 16%'   THEN 'Ottavi'
    WHEN upper(p_round) LIKE 'EIGHT FINAL%'   THEN 'Ottavi'
    WHEN upper(p_round) LIKE 'ROUND OF 32%'   THEN 'Sedicesimi'
    WHEN upper(p_round) LIKE 'ROUND OF %'     THEN 'Tabellone'
    WHEN upper(p_round) LIKE 'POOL %'         THEN 'Pool'
    WHEN upper(p_round) LIKE 'ROUND %'        THEN 'Turno preliminare'
    WHEN upper(p_round) LIKE 'LUCKY LOSER%'   THEN 'Turno preliminare'
    WHEN upper(p_round) LIKE '%QUOTA FOR%'    THEN 'Quota nazionale'
    ELSE 'Altro'
  END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_referee_stats()
RETURNS TABLE (season_rows INTEGER, career_rows INTEGER,
               tournament_rows INTEGER, match_rows INTEGER,
               category_rows INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  s INTEGER; c INTEGER; t INTEGER; m INTEGER; k INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(91);

  CREATE TEMP TABLE _designazioni ON COMMIT DROP AS
  SELECT DISTINCT r.vis_referee_no,
         r.referee_id                          AS referee_name,
         r.federation_code,
         EXTRACT(YEAR FROM mt.local_date)::INT AS season,
         mt.no                                 AS match_no,
         mt.tournament_no,
         tn.name                               AS tournament_name,
         tn.country, tn.gender,
         tn.type                               AS tournament_type,
         public.tournament_category(tn.type)   AS category,
         public.tournament_confederation(public.tournament_category(tn.type), tn.name)
                                               AS confederation,
         mt.local_date,
         mt.local_time::TEXT                   AS local_time,
         mt.round                              AS round_name,
         -- A reserve game in a team tie may have officials, but no teams or play.
         -- Keep the assignment. A missing final score alone is not enough to exclude it.
         CASE WHEN mt.status='1' AND mt.team_a_name IS NULL AND mt.team_b_name IS NULL
              AND coalesce(mt.match_points_a,0)+coalesce(mt.match_points_b,0)=0
              AND coalesce(mt.points_team_a_set1,0)+coalesce(mt.points_team_b_set1,0)=0
              AND coalesce(mt.duration_set1,'0')='0' THEN 'Scheduled only'
              ELSE public.match_phase(mt.round) END AS phase,
         coalesce(tn.type='11' OR tn.name ~* '(Nations Cup|Continental Cup|CCUP)', false) AS team_cup,
         mt.team_a_name, mt.team_b_name,
         mt.match_points_a, mt.match_points_b,
         mt.status,
         -- The same official listed twice has one assignment with unknown role.
         CASE WHEN count(*) OVER (PARTITION BY r.vis_referee_no, mt.no) = 1
              THEN mr.role END AS role
    FROM public.match_referees mr
    JOIN public.matches  mt ON mt.id = mr.match_id
    JOIN public.referees r  ON r.id  = mr.referee_id
    LEFT JOIN public.tournaments tn
           ON tn.vis_tournament_no::TEXT = mt.tournament_no
   WHERE mt.local_date IS NOT NULL
     AND r.vis_referee_no IS NOT NULL;

  DELETE FROM public.referee_season_stats WHERE true;
  INSERT INTO public.referee_season_stats (
    vis_referee_no, season, referee_name, federation_code,
    matches, as_first, as_second, tournaments, first_match, last_match)
  SELECT vis_referee_no, season,
         (array_agg(referee_name    ORDER BY local_date DESC))[1],
         (array_agg(federation_code ORDER BY local_date DESC))[1],
         count(*),
         count(*) FILTER (WHERE role = 'FIRST'),
         count(*) FILTER (WHERE role = 'SECOND'),
         count(DISTINCT tournament_no), min(local_date), max(local_date)
    FROM _designazioni GROUP BY vis_referee_no, season;
  GET DIAGNOSTICS s = ROW_COUNT;

  DELETE FROM public.referee_career_stats WHERE true;
  INSERT INTO public.referee_career_stats (
    vis_referee_no, referee_name, federation_code,
    matches, as_first, as_second, tournaments, seasons, first_match, last_match)
  SELECT vis_referee_no,
         (array_agg(referee_name    ORDER BY local_date DESC))[1],
         (array_agg(federation_code ORDER BY local_date DESC))[1],
         count(*),
         count(*) FILTER (WHERE role = 'FIRST'),
         count(*) FILTER (WHERE role = 'SECOND'),
         count(DISTINCT tournament_no), count(DISTINCT season),
         min(local_date), max(local_date)
    FROM _designazioni GROUP BY vis_referee_no;
  GET DIAGNOSTICS c = ROW_COUNT;

  DELETE FROM public.referee_tournament_stats WHERE true;
  INSERT INTO public.referee_tournament_stats (
    vis_referee_no, tournament_no, tournament_name, country, gender, season,
    tournament_type, category, confederation, rank,
    matches, as_first, as_second, first_match, last_match)
  SELECT vis_referee_no, tournament_no,
         (array_agg(tournament_name ORDER BY local_date DESC))[1],
         (array_agg(country         ORDER BY local_date DESC))[1],
         (array_agg(gender          ORDER BY local_date DESC))[1],
         (array_agg(season          ORDER BY local_date DESC))[1],
         (array_agg(tournament_type ORDER BY local_date DESC))[1],
         (array_agg(category        ORDER BY local_date DESC))[1],
         (array_agg(confederation   ORDER BY local_date DESC))[1],
         public.category_rank((array_agg(category ORDER BY local_date DESC))[1]),
         count(*),
         count(*) FILTER (WHERE role = 'FIRST'),
         count(*) FILTER (WHERE role = 'SECOND'),
         min(local_date), max(local_date)
    FROM _designazioni GROUP BY vis_referee_no, tournament_no;
  GET DIAGNOSTICS t = ROW_COUNT;

  DELETE FROM public.referee_match_log WHERE true;
  INSERT INTO public.referee_match_log (
    vis_referee_no, match_no, tournament_no, tournament_name, gender,
    category, confederation, season, local_date, local_time, round_name, phase, team_cup,
    role, team_a_name, team_b_name, match_points_a, match_points_b, status)
  SELECT DISTINCT ON (vis_referee_no, match_no)
         vis_referee_no, match_no, tournament_no, tournament_name, gender,
         category, confederation, season, local_date, local_time, round_name, phase, team_cup,
         role, team_a_name, team_b_name, match_points_a, match_points_b, status
    FROM _designazioni
   ORDER BY vis_referee_no, match_no, role;
  GET DIAGNOSTICS m = ROW_COUNT;

  DELETE FROM public.referee_category_stats WHERE true;
  INSERT INTO public.referee_category_stats (
    vis_referee_no, season, category, confederation, rank,
    matches, as_first, as_second, tournaments)
  SELECT vis_referee_no, season,
         COALESCE(category, 'Altro'),
         (array_agg(confederation ORDER BY local_date DESC))[1],
         public.category_rank(COALESCE(category, 'Altro')),
         count(*),
         count(*) FILTER (WHERE role = 'FIRST'),
         count(*) FILTER (WHERE role = 'SECOND'),
         count(DISTINCT tournament_no)
    FROM _designazioni
   GROUP BY vis_referee_no, season, COALESCE(category, 'Altro');
  GET DIAGNOSTICS k = ROW_COUNT;

  DROP TABLE _designazioni;
  season_rows := s; career_rows := c; tournament_rows := t;
  match_rows := m; category_rows := k;
  RETURN NEXT;
END $$;

REVOKE ALL ON FUNCTION public.refresh_referee_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_referee_stats() TO service_role;

create or replace function public.compare_referees(p_left text default null, p_right text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from beachref_coach.owner_account a
    join auth.users u on u.id = a.user_id
    where u.id = auth.uid() and a.verified_email = lower(u.email)
      and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until < now())
  ) then
    if p_left is null and p_right is null then return 'false'::jsonb; end if;
    raise insufficient_privilege;
  end if;
  if p_left is null and p_right is null then return 'true'::jsonb; end if;
  if p_left is null or p_right is null or p_left = p_right
    or (select count(*) from public.referee_career_stats
        where vis_referee_no in (p_left, p_right)) <> 2 then
    raise invalid_parameter_value;
  end if;

  return (
    with games as (
      select vis_referee_no, season, tournament_no, role, phase, team_cup,
             coalesce(category, 'Altro') as category,
             count(*) over (partition by match_no) = 2 as together
      from public.referee_match_log where vis_referee_no in (p_left, p_right)
    ), totals as (
      select vis_referee_no as id, season,
        count(*) as assignments, count(distinct tournament_no) as tournaments,
        count(*) filter (where role='FIRST') as r1,
        count(*) filter (where role='SECOND') as r2,
        count(*) filter (where phase='Finale') as finals,
        count(*) filter (where phase='Finale 3o posto') as bronze,
        count(*) filter (where phase='Semifinale') as semis,
        count(*) filter (where phase='Quarti') as quarters,
        count(*) filter (where together) as shared
      from games group by vis_referee_no, rollup(season)
    ), rounds as (
      select vis_referee_no as id, season, phase,
        count(*) filter (where role='FIRST') as r1,
        count(*) filter (where role='SECOND') as r2,
        count(*) filter (where role is null) as unknown,
        count(*) filter (where team_cup) as cup
      from games where phase in ('Finale','Finale 3o posto','Semifinale','Quarti')
      group by vis_referee_no, phase, rollup(season)
    ), levels as (
      select vis_referee_no as id, season, category, count(*) as n
      from games group by vis_referee_no, category, rollup(season)
    )
    select jsonb_agg(to_jsonb(t) || jsonb_build_object('rounds', coalesce((
      select jsonb_object_agg(r.phase,to_jsonb(r) - 'season' - 'id' - 'phase')
      from rounds r where r.id=t.id and r.season is not distinct from t.season
    ), '{}'::jsonb), 'levels', (
      select jsonb_object_agg(l.category,l.n) from levels l
      where l.id=t.id and l.season is not distinct from t.season
    ))) from totals t
  );
end $$;
revoke all on function public.compare_referees(text,text) from public,anon,authenticated;
grant execute on function public.compare_referees(text,text) to authenticated;

select * from public.refresh_referee_stats();
commit;
