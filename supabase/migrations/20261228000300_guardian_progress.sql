-- Project B only. Apply after recording delivery.
begin;
set local lock_timeout='5s';

-- Permit the same family to be verified independently by two academies.
-- Install the replacement uniqueness check before retiring the global one.
create unique index if not exists mm_guardianship_per_academy
  on public.guardianships(organisation_id,parent_id,student_id);
alter table public.guardianships drop constraint if exists guardianships_parent_id_student_id_key;

-- A verified link in one academy must never confer access in another.
create or replace function public.mm_guardian_access(p_org uuid,p_learner uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.has_role(p_org,'parent')
   and exists(select from public.guardianships g where g.parent_id=auth.uid()
     and g.student_id=p_learner and g.organisation_id=p_org and g.verified)
   and exists(select from public.memberships m where m.user_id=p_learner
     and m.organisation_id=p_org and m.role='student' and m.status='active')
   and not exists(select from public.memberships m where m.user_id=p_learner
     and m.organisation_id=p_org and m.status<>'active');
$$;
revoke all on function public.mm_guardian_access(uuid,uuid) from public,anon;
grant execute on function public.mm_guardian_access(uuid,uuid) to authenticated;

-- Preserve the existing one-argument profile check with active membership checks.
create or replace function public.is_guardian_of(student uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.guardianships g where g.parent_id=auth.uid()
   and g.student_id=student and public.mm_guardian_access(g.organisation_id,g.student_id));
$$;

alter policy "read permitted enrolments" on public.enrolments using (
 student_id=auth.uid() or public.is_org_admin(organisation_id) or public.teaches_class(class_id)
 or (status='active' and public.mm_guardian_access(organisation_id,student_id)));
alter policy "read permitted classes" on public.classes using (
 public.is_org_admin(organisation_id) or public.teaches_class(id) or public.is_enrolled(id)
 or exists(select from public.enrolments e where e.class_id=classes.id and e.status='active'
   and e.organisation_id=classes.organisation_id and public.mm_guardian_access(e.organisation_id,e.student_id)));
alter policy "read permitted sessions" on public.sessions using (
 public.is_org_admin(organisation_id) or public.teaches_class(class_id) or public.is_enrolled(class_id)
 or exists(select from public.enrolments e where e.class_id=sessions.class_id and e.status='active'
   and e.organisation_id=sessions.organisation_id and public.mm_guardian_access(e.organisation_id,e.student_id)));

-- Each selection is a guardianship ID. Derive both the learner and academy on the server.
create or replace function public.mm_guardian_progress(p_link uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 org uuid; learner uuid; links jsonb; report jsonb;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'academy',o.name,
   'name',coalesce(nullif(btrim(p.full_name),''),'Learner')) order by o.name,p.full_name,g.id),'[]')
 into links from public.guardianships g join public.organisations o on o.id=g.organisation_id
 join public.profiles p on p.id=g.student_id
 where g.parent_id=auth.uid() and public.mm_guardian_access(g.organisation_id,g.student_id);
 if p_link is null then return jsonb_build_object('links',links,'report',null); end if;
 select organisation_id,student_id into org,learner from public.guardianships g
 where g.id=p_link and g.parent_id=auth.uid() and public.mm_guardian_access(g.organisation_id,g.student_id);
 if not found then raise insufficient_privilege; end if;

 with courses as (
   select c.id,c.name,c.term from public.classes c where c.organisation_id=org
   and exists(select from public.enrolments e where e.class_id=c.id and e.organisation_id=org
     and e.student_id=learner and e.status='active')
 ), attendance as (
   select s.class_id,count(*) filter(where a.mark='present') as present,
     count(*) filter(where a.mark='late') as late,count(*) filter(where a.mark='absent') as absent,
     count(*) filter(where a.mark='excused') as excused
   from public.mm_attendance a join public.sessions s on s.id=a.session_id and s.organisation_id=org
   join courses c on c.id=s.class_id
   where a.organisation_id=org and a.student_id=learner and s.status='scheduled' and s.starts_at<=now()
   group by s.class_id
 ), videos as (
   select r.class_id,count(*) as available,count(*) filter(where p.completed) as completed
   from public.recordings r join courses c on c.id=r.class_id
   join public.recording_sources src on src.recording_id=r.id and src.organisation_id=org
   left join public.recording_progress p on p.recording_id=r.id and p.organisation_id=org and p.user_id=learner
   where r.organisation_id=org and r.status='published' group by r.class_id
 ), work as (
   select t.name,c.name as course,t.due_at,t.total_marks as total,
     coalesce(v.state,'pending') as state,v.score,v.feedback
   from public.mm_assessments t left join courses c on c.id=t.course_id
   left join lateral (
     select w.state,w.score,w.feedback from public.mm_coursework_versions w
     where w.assignment_id=t.id and w.organisation_id=org and w.student_id=learner
     order by w.revision desc limit 1
   ) v on true
   where t.organisation_id=org and t.status='published' and (t.course_id is null or c.id is not null)
   order by t.due_at desc nulls last,t.created_at desc,t.id
 ), exams as (
   select e.name,c.name as course,a.submitted_at,a.score,
     (select sum((q->>'marks')::numeric) from jsonb_array_elements(p.questions) q) as total
   from public.mm_exam_attempts a join public.mm_exams e on e.id=a.exam_id and e.organisation_id=org
   left join mentora_exam_private.papers p on p.attempt_id=a.id
   left join courses c on c.id=e.course_id
   where a.student_id=learner and a.organisation_id=org and a.submitted_at is not null
     and a.score is not null and e.status='published' and (e.course_id is null or c.id is not null)
   order by a.submitted_at desc,a.id
 )
 select jsonb_build_object('classes',coalesce((select jsonb_agg(jsonb_build_object(
   'name',c.name,'term',c.term,'present',coalesce(a.present,0),'late',coalesce(a.late,0),
   'absent',coalesce(a.absent,0),'excused',coalesce(a.excused,0),'completed',coalesce(v.completed,0),
   'available',coalesce(v.available,0)) order by c.name,c.id)
   from courses c left join attendance a on a.class_id=c.id left join videos v on v.class_id=c.id),'[]'),
   'work',coalesce((select jsonb_agg(to_jsonb(w)) from work w),'[]'),
   'exams',coalesce((select jsonb_agg(to_jsonb(x)) from exams x),'[]')) into report;
 return jsonb_build_object('links',links,'report',report);
end $$;
revoke all on function public.mm_guardian_progress(uuid) from public,anon;
grant execute on function public.mm_guardian_progress(uuid) to authenticated;

do $verify$
declare
 org uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid();
 guardian uuid:=gen_random_uuid(); learner uuid:=gen_random_uuid(); peer uuid:=gen_random_uuid();
 link uuid; second_link uuid; course uuid; foreign_course uuid; lesson uuid; video uuid; task uuid; exam uuid; attempt uuid;
 result jsonb; version_id uuid; scenario text;
begin
 begin
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    select u,u::text||'@example.invalid',now(),'{}' from unnest(array[owner_id,guardian,learner,peer]) u;
  insert into public.organisations(id,name,slug) values(org,'First','test-'||org),(other,'Second','test-'||other);
  insert into public.memberships(organisation_id,user_id,role) values
   (org,owner_id,'admin'),(other,owner_id,'admin'),(org,guardian,'parent'),(other,guardian,'parent'),
   (org,learner,'student'),(other,learner,'student'),(org,peer,'student');
  insert into public.guardianships(organisation_id,parent_id,student_id,verified)
    values(org,guardian,learner,true) returning id into link;
  insert into public.guardianships(organisation_id,parent_id,student_id,verified) values(org,guardian,peer,false);
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  course:=public.mentora_create_class_simple(org,'Physics','Physics');
  foreign_course:=public.mentora_create_class_simple(other,'Private','Private');
  insert into public.enrolments(organisation_id,class_id,student_id,status)
    values(org,course,learner,'active'),(other,foreign_course,learner,'active');
  insert into public.sessions(organisation_id,class_id,starts_at,ends_at)
    values(org,course,now(),now()+interval '1 hour') returning id into lesson;
  perform public.mm_session_attendance(org,lesson,learner,'absent');
  perform public.mm_session_attendance(org,lesson,learner,'late');
  insert into public.recordings(organisation_id,class_id,title,status,created_by)
    values(org,course,'Replay','published',owner_id) returning id into video;
  insert into public.recording_sources(organisation_id,recording_id,youtube_video_id) values(org,video,'test-id-001');
  insert into public.mm_assessments(organisation_id,course_id,name,status,total_marks)
    values(org,course,'Practice','published',10) returning id into task;
  insert into public.mm_assessments(organisation_id,name,status) values(org,'Hidden','draft'),(other,'Hidden','published');
  perform set_config('request.jwt.claim.sub',learner::text,true);
  perform public.save_recording_progress(video,90,true);
  result:=public.mm_coursework(org,task,'submit',null,'Secret answer');
  version_id:=(result#>>'{rows,0,id}')::uuid;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.mm_coursework(org,task,'return',version_id,null,null,'Revise');
  perform set_config('request.jwt.claim.sub',learner::text,true);
  result:=public.mm_coursework(org,task,'submit',version_id,'Secret revision');
  version_id:=(result#>>'{rows,0,id}')::uuid;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform public.mm_coursework(org,task,'mark',version_id,null,8,'Well done');
  reset role;
  insert into public.mm_exams(organisation_id,course_id,name,status,total_marks)
    values(org,course,'Quiz','published',50) returning id into exam;
  insert into public.mm_exam_attempts(organisation_id,exam_id,student_id,score,submitted_at,answers)
    values(org,exam,learner,4,now(),'{"private":"Secret"}') returning id into attempt;
  insert into mentora_exam_private.papers values(attempt,30,'[{"marks":5,"key":"Secret"}]');
  insert into public.mm_exam_attempts(organisation_id,exam_id,student_id,score,submitted_at)
    values(org,exam,peer,3,now());
  perform set_config('request.jwt.claim.sub',guardian::text,true);
  set local role authenticated;
  result:=public.mm_guardian_progress(link);
  if jsonb_array_length(result->'links')<>1 or result#>>'{links,0,id}' is distinct from link::text
    or result::text ~ 'Secret|Hidden|Private|test-id-001|Revise'
    or exists(select from public.enrolments where class_id=foreign_course)
    or exists(select from public.classes where id=foreign_course)
    then raise exception 'Guardian scope failed'; end if;
  if not (result->'report' @> '{"classes":[{"late":1,"absent":0,"completed":1,"available":1}],
    "work":[{"score":8,"state":"marked","feedback":"Well done"}],"exams":[{"score":4,"total":5}]}')
    or jsonb_array_length(result#>'{report,work}')<>1 or jsonb_array_length(result#>'{report,exams}')<>1
    then raise exception 'Report totals failed'; end if;
  reset role;
  insert into public.guardianships(organisation_id,parent_id,student_id,verified)
    values(other,guardian,learner,true) returning id into second_link;
  set local role authenticated;
  result:=public.mm_guardian_progress(second_link);
  if jsonb_array_length(result->'links')<>2 or result#>>'{report,classes,0,name}' is distinct from 'Private'
    or result::text ~ 'Physics|Well done|Quiz' or public.mm_guardian_progress(link)::text ~ 'Private|Hidden'
    then raise exception 'Independent academy links failed'; end if;
  reset role;
  update public.guardianships set verified=false where id=second_link;
  update public.enrolments set status='paused' where class_id=course;
  if public.mm_guardian_progress(link)->'report' is distinct from '{"classes":[],"work":[],"exams":[]}'::jsonb
    then raise exception 'Paused class leaked'; end if;
  foreach scenario in array array['unrelated','unverified','learner','parent'] loop
   if scenario='unrelated' then perform set_config('request.jwt.claim.sub',peer::text,true);
   elsif scenario='unverified' then
    perform set_config('request.jwt.claim.sub',guardian::text,true);
    update public.guardianships set verified=false where id=link;
   elsif scenario='learner' then
    update public.guardianships set verified=true where id=link;
    update public.memberships set status='suspended' where user_id=learner and organisation_id=org;
   else
    update public.memberships set status='active' where user_id=learner and organisation_id=org;
    update public.memberships set status='suspended' where user_id=guardian and organisation_id=org;
   end if;
   set local role authenticated;
   if public.mm_guardian_progress()->'links' is distinct from '[]'::jsonb then raise exception 'Link visible %',scenario; end if;
   begin
    perform public.mm_guardian_progress(link);
    raise exception 'Access allowed %',scenario;
   exception when insufficient_privilege then null; end;
   reset role;
  end loop;
  if has_function_privilege('anon','public.mm_guardian_progress(uuid)','execute') then raise exception 'Public report'; end if;
  raise exception 'Rollback fixtures' using errcode='M4099';
 exception when sqlstate 'M4099' then null; end;
 if exists(select from auth.users where id in(owner_id,guardian,learner,peer))
    or exists(select from public.organisations where id in(org,other))
    or exists(select from public.guardianships where id in(link,second_link))
    or exists(select from mentora_exam_private.papers where attempt_id=attempt)
    then raise exception 'Fixture rollback failed'; end if;
 perform set_config('mentora.m4_family','passed',true);
end $verify$;
notify pgrst,'reload schema';
select true as verified_links,true as academy_isolation,true as progress_and_results,
 true as suspension_protection,true as fixtures_rolled_back
where current_setting('mentora.m4_family',true)='passed';
commit;
