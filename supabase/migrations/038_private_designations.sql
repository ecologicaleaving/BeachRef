begin;
create schema if not exists beachref_coach;
revoke all on schema beachref_coach from public, anon, authenticated;
create table beachref_coach.drafts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  event_no text not null,
  revision integer not null,
  assignments jsonb not null,
  primary key(owner_id,event_no)
);
alter table beachref_coach.drafts enable row level security;
revoke all on beachref_coach.drafts from public, anon, authenticated;

-- Check live account state, never client-supplied metadata or a cached role.
-- Provision one verified account in the database only. Empty means closed.
create table beachref_coach.owner_account (
  singleton boolean primary key default true check(singleton),
  user_id uuid not null references auth.users(id) on delete cascade,
  verified_email text not null
);
alter table beachref_coach.owner_account enable row level security;
revoke all on beachref_coach.owner_account from public, anon, authenticated;

create function public.coach_draft(p_event text, p_revision integer default null,
                                   p_assignments jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  result beachref_coach.drafts;
begin
  if not exists (
    select 1 from auth.users u where u.id = actor and u.email_confirmed_at is not null
      and u.deleted_at is null and (u.banned_until is null or u.banned_until < now())
      and exists (select 1 from beachref_coach.owner_account a
                  where a.user_id=u.id and a.verified_email=lower(u.email))
  ) then
    raise insufficient_privilege;
  end if;
  if p_event is null or p_event !~ '^[1-9][0-9]{0,11}$' then
    raise invalid_parameter_value;
  end if;
  if p_revision is null and p_assignments is null then
    select * into result from beachref_coach.drafts
      where owner_id=actor and event_no=p_event;
  else
    if p_revision is null or p_assignments is null or jsonb_typeof(p_assignments)<>'object'
       or octet_length(p_assignments::text)>200000 then
      raise invalid_parameter_value;
    end if;
    if exists (select from jsonb_each(p_assignments) x
      where x.key !~ '^[0-9]{1,12}$' or jsonb_typeof(x.value)<>'array'
      or x.value::text !~ '^\["[0-9]{0,12}", "[0-9]{0,12}"\]$'
      or (x.value->>0 <> '' and x.value->>0=x.value->>1)) then
      raise invalid_parameter_value;
    end if;
    if p_revision=0 then
      insert into beachref_coach.drafts values(actor,p_event,1,p_assignments)
        on conflict do nothing returning * into result;
    else
      update beachref_coach.drafts set revision=revision+1,assignments=p_assignments
        where owner_id=actor and event_no=p_event and revision=p_revision
        returning * into result;
    end if;
    if not found then raise serialization_failure; end if;
  end if;
  return jsonb_build_object('revision',coalesce(result.revision,0),
                            'assignments',coalesce(result.assignments,'{}'::jsonb));
end $$;
revoke all on function public.coach_draft(text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.coach_draft(text,integer,jsonb) to authenticated;
commit;
