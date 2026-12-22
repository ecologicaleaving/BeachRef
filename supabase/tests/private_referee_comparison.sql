-- Run as a privileged test role in a seeded database with one owner and two referees.
begin;
do $test$
declare owner_id uuid; a text; b text; payload jsonb;
begin
select user_id into strict owner_id from beachref_coach.owner_account;
select vis_referee_no into a from public.referee_career_stats order by matches desc limit 1;
select vis_referee_no into b from public.referee_career_stats order by matches desc limit 1 offset 1;
perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
if public.compare_referees()<>'false'::jsonb then raise exception 'non-owner capability'; end if;
begin perform public.compare_referees(a,b); raise exception 'non-owner allowed'; exception when insufficient_privilege then null; end;
perform set_config('request.jwt.claim.sub',owner_id::text,true);
if public.compare_referees()<>'true'::jsonb then raise exception 'owner denied'; end if;
begin perform public.compare_referees(a,a); raise exception 'duplicate allowed'; exception when invalid_parameter_value then null; end;
payload:=public.compare_referees(a,b);
if jsonb_array_length(payload) < 4 or (select count(*) from jsonb_array_elements(payload) x join public.referee_career_stats c on c.vis_referee_no=x->>'id' where x->>'season' is null and c.matches=(x->>'assignments')::int and c.as_first=(x->>'r1')::int and c.tournaments=(x->>'tournaments')::int)<>2 then raise exception 'wrong summaries'; end if;
if exists(select 1 from jsonb_array_elements(payload) x where (x->>'assignments')::int<>(select sum(value::int) from jsonb_each_text(x->'levels'))) then raise exception 'wrong categories'; end if;
end $test$;
rollback;
