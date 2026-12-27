-- Project B only, after timetable and attendance. Recorded marks only.
begin;
set local lock_timeout='5s';

create or replace function public.mm_attendance_report(
 p_org uuid,p_from date,p_to date,p_search text default '',p_page integer default 0
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 staff boolean;
 result jsonb;
begin
 if auth.uid() is null or not public.is_org_member(p_org) then
   raise exception 'Access denied' using errcode='42501';
 end if;
 staff:=public.is_org_admin(p_org) or public.has_role(p_org,'academic_admin');
 if not staff and not public.has_role(p_org,'teacher') then
   raise exception 'Access denied' using errcode='42501';
 end if;
 if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
   or p_to<p_from or p_to-p_from>365 or p_page is null or p_page not between 0 and 100000
   or p_search is null or length(p_search)>100 then
   raise exception 'Invalid report filters' using errcode='22023';
 end if;

 -- Preserve marked history after enrolment changes. Use current staff authority.
 with marks as (
   select c.id as class_id,c.name as course,c.term,a.student_id,p.full_name as learner,
          s.id as lesson,s.starts_at,s.title,a.mark
   from public.sessions s
   join public.classes c on c.id=s.class_id and c.organisation_id=p_org
   join public.mm_attendance a on a.session_id=s.id and a.organisation_id=p_org
   join public.profiles p on p.id=a.student_id
   where s.organisation_id=p_org and s.status='scheduled' and s.starts_at<=now()
     and s.starts_at >= (p_from::timestamp at time zone 'UTC')
     and s.starts_at < ((p_to+1)::timestamp at time zone 'UTC')
     and (staff or public.teaches_class(s.class_id))
     and strpos(lower(concat_ws(' ',c.name,c.term,p.full_name)),lower(btrim(p_search)))>0
 ), grouped as (
   select class_id,course,term,student_id,learner,
     count(*) filter(where mark='present') as present,
     count(*) filter(where mark='late') as late,
     count(*) filter(where mark='absent') as absent,
     count(*) filter(where mark='excused') as excused
   from marks group by class_id,course,term,student_id,learner
 ), page as (
   select * from grouped order by course,class_id,learner,student_id limit 50 offset p_page*50
 ), details as (
   select m.class_id,m.student_id,jsonb_agg(jsonb_build_object(
     'title',m.title,'starts_at',m.starts_at,'mark',m.mark
   ) order by m.starts_at desc,m.lesson) as history
   from marks m join page using(class_id,student_id) group by m.class_id,m.student_id
 ), totals as (
   select count(*) as groups,coalesce(sum(present),0) as present,coalesce(sum(late),0) as late,
     coalesce(sum(absent),0) as absent,coalesce(sum(excused),0) as excused from grouped
 )
 select jsonb_build_object('totals',to_jsonb(totals),'rows',coalesce((
   select jsonb_agg(to_jsonb(g)||jsonb_build_object('history',d.history)
     order by g.course,g.class_id,g.learner,g.student_id)
   from page g join details d using(class_id,student_id)
 ),'[]'::jsonb)) into result from totals;
 return result;
end $$;
revoke all on function public.mm_attendance_report(uuid,date,date,text,integer) from public,anon,authenticated;
grant execute on function public.mm_attendance_report(uuid,date,date,text,integer) to authenticated;

do $verify$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid();
 tutor uuid:=gen_random_uuid(); learner uuid:=gen_random_uuid(); course uuid; other_course uuid;
 lesson uuid; report jsonb; today date:=(now() at time zone 'UTC')::date;
begin
 begin
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    select u,u::text||'@example.invalid',now(),'{}' from unnest(array[owner_id,tutor,learner]) u;
  insert into public.organisations(id,name,slug) values(a,'First','test-'||a),(b,'Second','test-'||b);
  insert into public.memberships(organisation_id,user_id,role) values
    (a,owner_id,'admin'),(b,owner_id,'admin'),(a,tutor,'teacher'),(a,learner,'student');
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  course:=public.mentora_create_class_simple(a,'First','Physics','Batch A');
  other_course:=public.mentora_create_class_simple(a,'Second','Physics','Batch B');
  insert into public.class_teachers(organisation_id,class_id,teacher_id) values(a,course,tutor);
  insert into public.enrolments(organisation_id,class_id,student_id,status)
    values(a,course,learner,'active'),(a,other_course,learner,'active');
  insert into public.sessions(organisation_id,class_id,starts_at,ends_at)
    values(a,course,now(),now()+interval '1 hour') returning id into lesson;
  perform public.mm_session_attendance(a,lesson,learner,'absent');
  perform public.mm_session_attendance(a,lesson,learner,'late');
  insert into public.sessions(organisation_id,class_id,starts_at,ends_at)
    values(a,other_course,now(),now()+interval '1 hour') returning id into lesson;
  perform public.mm_session_attendance(a,lesson,learner,'excused');
  report:=public.mm_attendance_report(a,today,today);
  if report->'totals' is distinct from '{"groups":2,"present":0,"late":1,"absent":0,"excused":1}'::jsonb
    or jsonb_array_length(report->'rows')<>2 then raise exception 'Wrong totals'; end if;
  if public.mm_attendance_report(b,today,today)->'rows' is distinct from '[]'::jsonb
    or public.mm_attendance_report(a,today-1,today-1)->'rows' is distinct from '[]'::jsonb
    or public.mm_attendance_report(a,today,today,'batch b')#>>'{rows,0,history,0,mark}' is distinct from 'excused'
    then raise exception 'Filter or academy check failed'; end if;
  report:=public.mm_attendance_report(a,today,today,'',1);
  if report->'rows' is distinct from '[]'::jsonb or report#>>'{totals,groups}' is distinct from '2'
    then raise exception 'Page totals changed'; end if;
  begin
    perform public.mm_attendance_report(a,today-366,today);
    raise exception 'Oversize interval allowed';
  exception when invalid_parameter_value then null; end;
  update public.enrolments set status='paused' where class_id=course;
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  report:=public.mm_attendance_report(a,today,today);
  if report->'totals' is distinct from '{"groups":1,"present":0,"late":1,"absent":0,"excused":0}'::jsonb
    or report#>>'{rows,0,history,0,mark}' is distinct from 'late'
    or jsonb_array_length(report#>'{rows,0,history}')<>1 then raise exception 'Teacher scope or history failed'; end if;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  begin
    perform public.mm_attendance_report(a,today,today);
    raise exception 'Student gained access';
  exception when insufficient_privilege then null; end;
  reset role;
  update public.memberships set status='suspended' where organisation_id=a and user_id=tutor;
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  begin
    perform public.mm_attendance_report(a,today,today);
    raise exception 'Suspended teacher retained access';
  exception when insufficient_privilege then null; end;
  if has_function_privilege('anon','public.mm_attendance_report(uuid,date,date,text,integer)','execute')
    then raise exception 'Anonymous access'; end if;
  raise exception 'Rollback fixtures' using errcode='M3399';
 exception when sqlstate 'M3399' then null; end;
 if exists(select from public.organisations where id in(a,b))
   or exists(select from auth.users where id in(owner_id,tutor,learner))
   or exists(select from public.sessions where organisation_id=a)
   or exists(select from public.mm_attendance where organisation_id=a)
   or exists(select from public.mm_audit_logs where organisation_id=a)
   then raise exception 'Fixture rollback failed'; end if;
 perform set_config('mentora.m3_report','passed',true);
end $verify$;
notify pgrst,'reload schema';
select true as report_totals,true as report_scope,true as corrected_history,true as fixtures_rolled_back
where current_setting('mentora.m3_report',true)='passed';
commit;
