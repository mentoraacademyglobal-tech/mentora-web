-- Project B only. Preserve existing rows and Manager read policies.
begin;
set local lock_timeout='5s';
create unique index if not exists mm_student_presence_academy_student
  on public.mm_student_presence(organisation_id,student_id);
alter table public.mm_student_presence drop constraint if exists mm_student_presence_student_id_key;

-- No caller-supplied identity or timestamp. Direct Student table access stays closed.
create or replace function public.mm_student_heartbeat(p_academy uuid,p_path text)
returns void language plpgsql security definer set search_path='' as $$
declare
  learner uuid := auth.uid();
begin
  if learner is null or not public.is_org_member(p_academy) or not exists (
    select 1 from public.memberships
    where user_id=learner and organisation_id=p_academy and role='student' and status='active'
  ) then
    raise insufficient_privilege using message='Active student membership required';
  end if;
  insert into public.mm_student_presence(organisation_id,student_id,current_page,last_seen_at)
  values(p_academy,learner,
    case when p_path ~ '^/[a-zA-Z0-9_/-]{0,179}$' and p_path not like '//%'
      then p_path else '/dashboard' end,clock_timestamp())
  on conflict(organisation_id,student_id) do update
    set current_page=excluded.current_page,last_seen_at=excluded.last_seen_at;
end $$;
revoke all on function public.mm_student_heartbeat(uuid,text) from public,anon;
grant execute on function public.mm_student_heartbeat(uuid,text) to authenticated;

-- Fail the transaction if the scoped update or a denial behaves unexpectedly.
do $verify$
declare
  a uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid();
  learner uuid:=gen_random_uuid();
  staff uuid:=gen_random_uuid();
begin
  if has_function_privilege('anon','public.mm_student_heartbeat(uuid,text)','execute') then
    raise exception 'Anonymous heartbeat allowed';
  end if;
  begin
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
      (learner,learner::text||'@example.invalid',now(),'{}'),(staff,staff::text||'@example.invalid',now(),'{}');
    insert into public.organisations(id,name,slug) values(a,'First','test-'||a),(b,'Second','test-'||b);
    insert into public.memberships(organisation_id,user_id,role) values
      (a,learner,'student'),(b,learner,'student'),(a,staff,'admin');
    perform set_config('request.jwt.claim.sub',learner::text,true);
    set local role authenticated;
    perform public.mm_student_heartbeat(a,'/dashboard');
    perform public.mm_student_heartbeat(b,'/private?secret=ignored');
    perform public.mm_student_heartbeat(a,'/rewards');
    begin
      perform public.mm_student_heartbeat(gen_random_uuid(),'/dashboard');
      raise exception 'Nonmember allowed';
    exception when insufficient_privilege then null; end;
    reset role;
    if (select count(*) from public.mm_student_presence where student_id=learner and
        ((organisation_id=a and current_page='/rewards') or (organisation_id=b and current_page='/dashboard')))<>2
      then raise exception 'Presence isolation failed'; end if;
    update public.memberships set status='suspended' where user_id=learner and organisation_id=a;
    set local role authenticated;
    begin
      perform public.mm_student_heartbeat(a,'/dashboard');
      raise exception 'Suspended student allowed';
    exception when insufficient_privilege then null; end;
    perform set_config('request.jwt.claim.sub',staff::text,true);
    if (select count(*) from public.mm_student_presence where student_id=learner)<>1
      then raise exception 'Manager visibility failed'; end if;
    begin
      perform public.mm_student_heartbeat(a,'/dashboard');
      raise exception 'Nonstudent allowed';
    exception when insufficient_privilege then null; end;
    reset role;
    raise exception 'Roll back test data' using errcode='M2999';
  exception when sqlstate 'M2999' then null;
  end;
  if exists(select 1 from auth.users where id in (learner,staff))
    or exists(select 1 from public.organisations where id in (a,b))
    or exists(select 1 from public.mm_student_presence where student_id=learner)
    then raise exception 'Fixture rollback failed'; end if;
end $verify$;
notify pgrst,'reload schema';
commit;
select to_regclass('public.mm_student_presence_academy_student') is not null as academy_index,
  has_function_privilege('authenticated','public.mm_student_heartbeat(uuid,text)','execute') as authenticated_allowed,
  not has_function_privilege('anon','public.mm_student_heartbeat(uuid,text)','execute') as anonymous_denied;
