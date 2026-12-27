-- Project B only. Apply after class integrity. No backfill of existing sessions.
begin;
set local lock_timeout='5s';

create table if not exists public.mm_attendance (
 organisation_id uuid not null references public.organisations,
 session_id uuid not null references public.sessions,
 student_id uuid not null references public.profiles,
 mark text not null check(mark in ('present','late','absent','excused')),
 marked_by uuid not null references public.profiles,
 marked_at timestamptz not null default now(),
 primary key(session_id,student_id)
);
alter table public.mm_attendance enable row level security;
revoke all on public.mm_attendance from public,anon,authenticated;
create index if not exists mm_schedule_window on public.sessions(organisation_id,starts_at,ends_at)
 where status='scheduled';

-- Shared lead tutors also reserve time, without conferring teaching access.
create or replace function public.mm_guard_schedule() returns trigger
language plpgsql security definer set search_path='' as $$
declare academy uuid:=new.organisation_id; course uuid; lesson uuid; instructor uuid;
begin
 if tg_table_name='sessions' then
   if tg_op='UPDATE' then
     if (old.id,old.organisation_id,old.class_id) is distinct from (new.id,academy,new.class_id)
       then raise exception 'Invalid lesson scope' using errcode='M3201'; end if;
     if (old.starts_at,old.ends_at,old.status) is not distinct from (new.starts_at,new.ends_at,new.status)
       then return new; end if;
     if exists(select from public.mm_attendance where session_id=new.id)
       then raise exception 'Attendance already recorded' using errcode='M3203'; end if;
   end if;
   if not isfinite(new.starts_at) or not isfinite(new.ends_at) or new.ends_at<=new.starts_at
     or not exists(select from public.classes where id=new.class_id and organisation_id=academy)
     then raise exception 'Invalid lesson' using errcode='M3201'; end if;
   if new.status='cancelled' then return new; end if;
   course:=new.class_id;
   lesson:=new.id;
 elsif tg_table_name='classes' then
   if new.tutor_id is null or new.tutor_id is not distinct from old.tutor_id then return new; end if;
   course:=new.id;
   instructor:=new.tutor_id;
 else
   course:=new.class_id;
   instructor:=new.teacher_id;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('schedule:'||academy::text,0));
 if exists(
   with teachers as (
     select class_id,teacher_id from public.class_teachers where organisation_id=academy
     union all select id,tutor_id from public.classes where organisation_id=academy and tutor_id is not null
   )
   select from public.sessions s join public.sessions other
     on other.organisation_id=academy and other.id<>s.id and other.status='scheduled'
       and other.starts_at<s.ends_at and s.starts_at<other.ends_at
   where s.organisation_id=academy and s.class_id=course and s.status='scheduled'
     and (s.id=lesson or (lesson is null and s.ends_at>now()))
     and ((lesson is not null and other.class_id=course) or
       (other.class_id<>course and exists(
         select from teachers t join teachers u using(teacher_id)
         where t.class_id=course and u.class_id=other.class_id
           and (instructor is null or t.teacher_id=instructor))))
 ) then raise exception 'Timetable conflict' using errcode='M3202'; end if;
 return new;
end $$;
revoke all on function public.mm_guard_schedule() from public,anon,authenticated;
drop trigger if exists mm_guard_schedule on public.sessions;
create trigger mm_guard_schedule after insert or update on public.sessions
 for each row execute function public.mm_guard_schedule();
drop trigger if exists mm_guard_schedule on public.classes;
create trigger mm_guard_schedule after update of tutor_id on public.classes
 for each row execute function public.mm_guard_schedule();
drop trigger if exists mm_guard_schedule on public.class_teachers;
create trigger mm_guard_schedule after insert or update on public.class_teachers
 for each row execute function public.mm_guard_schedule();

-- Apply the link and time edit in one transaction under the caller's RLS.
create or replace function public.mm_edit_lesson(p_org uuid,p_session uuid,p_changes jsonb,p_url text)
returns public.sessions language plpgsql security invoker set search_path='' as $$
declare result public.sessions;
begin
 update public.sessions set title=coalesce(p_changes->>'title',title),
   starts_at=coalesce((p_changes->>'starts_at')::timestamptz,starts_at),
   ends_at=coalesce((p_changes->>'ends_at')::timestamptz,ends_at),
   status=coalesce(p_changes->>'status',status)
 where id=p_session and organisation_id=p_org returning * into strict result;
 if p_url is not null then perform public.mm_set_meeting_link(p_session,p_url); end if;
 return result;
end $$;

create or replace function public.mm_session_attendance(p_org uuid,p_session uuid default null,
 p_student uuid default null,p_mark text default null,p_page integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare staff boolean; lesson public.sessions; previous text; roster jsonb;
begin
 if auth.uid() is null or not public.is_org_member(p_org)
   then raise exception 'Access denied' using errcode='42501'; end if;
 staff:=public.is_org_admin(p_org) or public.has_role(p_org,'academic_admin');
 if not staff and not public.has_role(p_org,'teacher')
   then raise exception 'Access denied' using errcode='42501'; end if;
 if (p_student is null)<>(p_mark is null) or p_mark not in ('present','late','absent','excused')
   or (p_session is null and p_student is not null) or p_page is null or p_page not between 0 and 100000
   then raise exception 'Invalid request' using errcode='22023'; end if;
 if p_session is null then
   return (select coalesce(jsonb_agg(x),'[]') from (
     select s.id,s.title,c.name as course,c.term,s.starts_at from public.sessions s
     join public.classes c on c.id=s.class_id and c.organisation_id=p_org
     where s.organisation_id=p_org and s.starts_at<=now() and s.status='scheduled'
       and (staff or public.teaches_class(s.class_id))
     order by s.starts_at desc,s.id limit 30 offset p_page*30
   ) x);
 end if;
 select * into lesson from public.sessions where id=p_session and organisation_id=p_org
   and status='scheduled' and starts_at<=now() and (staff or public.teaches_class(class_id))
   for update;
 if not found then raise exception 'Session unavailable' using errcode='42501'; end if;
 if p_student is not null then
   perform 1 from public.enrolments where organisation_id=p_org and class_id=lesson.class_id
     and student_id=p_student and status='active' and started_on<=lesson.starts_at::date for share;
   if not found then raise exception 'Outside roster' using errcode='42501'; end if;
   perform 1 from public.memberships where organisation_id=p_org and user_id=p_student order by id for share;
   if not exists(select from public.memberships where organisation_id=p_org and user_id=p_student
     and role='student' and status='active') or exists(select from public.memberships where
     organisation_id=p_org and user_id=p_student and status<>'active')
     then raise exception 'Inactive learner' using errcode='42501'; end if;
   select mark into previous from public.mm_attendance where session_id=p_session and student_id=p_student;
   if previous is distinct from p_mark then
     insert into public.mm_attendance(organisation_id,session_id,student_id,mark,marked_by)
       values(p_org,p_session,p_student,p_mark,auth.uid())
       on conflict(session_id,student_id) do update set mark=p_mark,marked_by=auth.uid(),marked_at=now();
     insert into public.mm_audit_logs(organisation_id,actor_id,action,entity,entity_id,details)
       values(p_org,auth.uid(),'attendance_marked','sessions',p_session,
         jsonb_build_object('student_id',p_student,'previous',previous,'mark',p_mark));
   end if;
 end if;
 select coalesce(jsonb_agg(x order by x.name,x.student_id),'[]') into roster from (
   select e.student_id,p.full_name as name,a.mark,
     (select min(j.joined_at) from public.session_joins j where j.session_id=p_session
       and j.organisation_id=p_org and j.user_id=e.student_id) as joined_at
   from public.enrolments e join public.profiles p on p.id=e.student_id
   left join public.mm_attendance a on a.session_id=p_session and a.student_id=e.student_id and a.organisation_id=p_org
   where e.class_id=lesson.class_id and e.organisation_id=p_org and e.status='active'
     and e.started_on<=lesson.starts_at::date
     and exists(select from public.memberships where organisation_id=p_org and user_id=e.student_id and role='student')
     and not exists(select from public.memberships where organisation_id=p_org and user_id=e.student_id and status<>'active')
 ) x;
 return roster;
end $$;
revoke all on function public.mm_session_attendance(uuid,uuid,uuid,text,integer),
 public.mm_edit_lesson(uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.mm_session_attendance(uuid,uuid,uuid,text,integer),
 public.mm_edit_lesson(uuid,uuid,jsonb,text) to authenticated;

do $verify$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid();
 tutor uuid:=gen_random_uuid(); learner uuid:=gen_random_uuid(); course uuid; second_course uuid;
 lesson uuid; other_id uuid; future_id uuid; adjacent uuid; rows_seen jsonb; slot timestamptz:=now()+interval '1 day';
begin
 begin
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    select u,u::text||'@example.invalid',now(),'{}' from unnest(array[owner_id,tutor,learner]) u;
  insert into public.organisations(id,name,slug) values(a,'First','test-'||a),(b,'Second','test-'||b);
  insert into public.memberships(organisation_id,user_id,role) values
    (a,owner_id,'admin'),(b,owner_id,'admin'),(a,tutor,'teacher'),(a,learner,'student');
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  course:=public.mentora_create_class_simple(a,'First','Physics');
  second_course:=public.mentora_create_class_simple(a,'Second','Physics');
  insert into public.class_teachers(organisation_id,class_id,teacher_id) values(a,course,tutor);
  insert into public.enrolments(organisation_id,class_id,student_id,status) values(a,course,learner,'active');
  insert into public.sessions(organisation_id,class_id,starts_at,ends_at) values
    (a,course,now(),now()+interval '1 hour') returning id into lesson;
  insert into public.sessions(organisation_id,class_id,starts_at,ends_at) values
    (a,course,slot,slot+interval '1 hour') returning id into future_id;
  insert into public.sessions(organisation_id,class_id,starts_at,ends_at) values
    (a,course,slot+interval '1 hour',slot+interval '2 hours') returning id into adjacent;
  begin
    perform public.mm_edit_lesson(a,adjacent,jsonb_build_object('starts_at',slot),'https://example.invalid');
    raise exception 'Overlapping edit accepted';
  exception when sqlstate 'M3202' then null; end;
  insert into public.sessions(organisation_id,class_id,starts_at,ends_at)
    values(a,second_course,slot,slot+interval '1 hour');
  begin
    update public.classes set tutor_id=tutor where id=second_course;
    raise exception 'Overlapping lead accepted';
  exception when sqlstate 'M3202' then null; end;
  begin
    insert into public.class_teachers(organisation_id,class_id,teacher_id) values(a,second_course,tutor);
    raise exception 'Overlapping teaching assignment accepted';
  exception when sqlstate 'M3202' then null; end;
  update public.sessions set status='cancelled' where class_id=second_course;
  insert into public.sessions(organisation_id,class_id,starts_at,ends_at)
    values(a,second_course,now()-interval '3 hours',now()-interval '2 hours') returning id into other_id;
  reset role;
  insert into public.session_joins(organisation_id,session_id,user_id) values(a,lesson,learner);
  set local role authenticated;
  update public.classes set tutor_id=tutor where id=second_course;
  begin
    insert into public.sessions(organisation_id,class_id,starts_at,ends_at)
      values(a,second_course,slot,slot+interval '1 hour');
    raise exception 'Teacher overlap accepted';
  exception when sqlstate 'M3202' then null; end;
  begin
    perform public.mm_session_attendance(b,lesson);
    raise exception 'Wrong academy accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  begin
    perform public.mm_session_attendance(a,lesson,learner,'present');
    raise exception 'Self marking allowed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  begin
    perform public.mm_session_attendance(a,other_id);
    raise exception 'Lead label allowed roster access';
  exception when insufficient_privilege then null; end;
  begin
    perform public.mm_session_attendance(a,future_id,learner,'present');
    raise exception 'Premature mark allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.mm_session_attendance(a,lesson,owner_id,'present');
    raise exception 'Unenrolled mark allowed';
  exception when insufficient_privilege then null; end;
  if jsonb_array_length(public.mm_session_attendance(a))<>1 then raise exception 'Wrong lesson list'; end if;
  rows_seen:=public.mm_session_attendance(a,lesson);
  if jsonb_array_length(rows_seen)<>1 or rows_seen->0->>'joined_at' is null or rows_seen->0->>'mark' is not null then raise exception 'Wrong roster'; end if;
  perform public.mm_session_attendance(a,lesson,learner,'absent');
  perform public.mm_session_attendance(a,lesson,learner,'absent');
  rows_seen:=public.mm_session_attendance(a,lesson,learner,'late');
  if rows_seen->0->>'mark' is distinct from 'late' then raise exception 'Correction failed'; end if;
  begin
    update public.sessions set status='cancelled' where id=lesson;
    raise exception 'Marked session changed';
  exception when sqlstate 'M3203' then null; end;
  reset role;
  update public.memberships set status='suspended' where organisation_id=a and user_id=learner;
  if public.mm_session_attendance(a,lesson)<>'[]'::jsonb then raise exception 'Suspended learner visible'; end if;
  begin
    perform public.mm_session_attendance(a,lesson,learner,'present');
    raise exception 'Inactive mark accepted';
  exception when insufficient_privilege then null; end;
  update public.memberships set status='suspended' where organisation_id=a and user_id=tutor;
  begin
    perform public.mm_session_attendance(a,lesson);
    raise exception 'Suspended teacher retained access';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.mm_audit_logs where entity_id=lesson and action='attendance_marked')<>2
    or exists(select from public.session_meetings where session_id=adjacent)
    or has_table_privilege('authenticated','public.mm_attendance','SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('anon','public.mm_session_attendance(uuid,uuid,uuid,text,integer)','execute')
    then raise exception 'Audit or permissions failed'; end if;
  raise exception 'Rollback fixtures' using errcode='M3299';
 exception when sqlstate 'M3299' then null; end;
 if exists(select from public.organisations where id in(a,b))
   or exists(select from auth.users where id in(owner_id,tutor,learner))
   or exists(select from public.sessions where organisation_id=a)
   or exists(select from public.mm_attendance where organisation_id=a)
   or exists(select from public.mm_audit_logs where organisation_id=a)
   then raise exception 'Fixture rollback failed'; end if;
 perform set_config('mentora.m3_schedule','passed',true);
end $verify$;
notify pgrst,'reload schema';
select true as timetable_conflicts,true as attendance_scope,true as attendance_corrections,true as fixtures_rolled_back
where current_setting('mentora.m3_schedule',true)='passed';
commit;
