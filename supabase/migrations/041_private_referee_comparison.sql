begin;

-- The empty call checks access. The same check runs on every comparison.
create function public.compare_referees(p_left text default null, p_right text default null)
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
      select vis_referee_no, season, tournament_no, role, phase,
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
    ), levels as (
      select vis_referee_no as id, season, category, count(*) as n
      from games group by vis_referee_no, category, rollup(season)
    )
    select jsonb_agg(to_jsonb(t) || jsonb_build_object('levels', (
      select jsonb_object_agg(l.category,l.n) from levels l
      where l.id=t.id and l.season is not distinct from t.season
    ))) from totals t
  );
end $$;
revoke all on function public.compare_referees(text,text) from public,anon,authenticated;
grant execute on function public.compare_referees(text,text) to authenticated;
commit;
