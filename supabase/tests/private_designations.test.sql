-- Run on a disposable database with psql -f private_designations.test.sql
\set ON_ERROR_STOP on
\ir fixtures/production_shape.sql
alter table auth.users add column email_confirmed_at timestamptz,
  add column deleted_at timestamptz, add column banned_until timestamptz;
\ir ../migrations/038_private_designations.sql
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-0000-0000-000000000001', 'coach@example.org', now()),
 ('00000000-0000-0000-0000-000000000002', 'other@example.org', now());
insert into beachref_coach.owner_account(user_id,verified_email)
select id,lower(email) from auth.users where email='coach@example.org';
set local test.uid='00000000-0000-0000-0000-000000000002';
set local role anon;
do $$begin
  perform public.coach_draft('123');
  raise exception 'anonymous read';
exception when insufficient_privilege then null; end$$;
set local role authenticated;
do $$begin
  perform public.coach_draft('123',0,'{}');
  raise exception 'other account wrote draft';
exception when insufficient_privilege then null; end$$;
set local test.uid='00000000-0000-0000-0000-000000000001';
select public.coach_draft('123',0,'{"42":["1","2"]}');
do $$begin
  if public.coach_draft('123')->>'revision' is distinct from '1' then
    raise exception 'missing saved revision';
  end if;
  perform public.coach_draft('123',0,'{}');
  raise exception 'stale update accepted';
exception when serialization_failure then null; end$$;
reset role;
update auth.users set email_confirmed_at=null;
set local role authenticated;
do $$begin
  perform public.coach_draft('123');
  raise exception 'unverified account read draft';
exception when insufficient_privilege then null; end$$;
rollback;
