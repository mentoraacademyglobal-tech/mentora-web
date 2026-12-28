-- Project B only. Apply after the M3 reporting migration.
begin;
set local lock_timeout='5s';

create table if not exists public.mm_coursework_versions (
 id uuid primary key default gen_random_uuid(),
 organisation_id uuid not null references public.organisations,
 assignment_id uuid not null references public.mm_assessments,
 student_id uuid not null references public.profiles,
 revision integer not null check(revision>0),
 answer text not null check(length(answer) between 1 and 12000),
 submitted_at timestamptz not null default clock_timestamp(),
 state text not null default 'submitted' check(state in ('submitted','returned','marked')),
 score integer check(score>=0),
 feedback text check(length(feedback) between 1 and 4000),
 revision_feedback text,
 reviewer_id uuid references public.profiles,
 reviewed_at timestamptz,
 unique(assignment_id,student_id,revision),
 check(reviewer_id is distinct from student_id),
 check((state='submitted' and reviewer_id is null and reviewed_at is null and feedback is null and score is null)
    or (state<>'submitted' and reviewer_id is not null and reviewed_at is not null and feedback is not null
        and (state='marked' or score is null)))
);
alter table public.mm_coursework_versions enable row level security;
revoke all on public.mm_coursework_versions from public,anon,authenticated;

-- An assignment with submissions must keep its audience and grading scale.
create or replace function public.mm_guard_coursework() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (old.organisation_id,old.course_id,old.total_marks) is distinct from
    (new.organisation_id,new.course_id,new.total_marks) and exists(
      select from public.mm_coursework_versions where assignment_id=old.id)
 then raise exception 'Assignment has submissions' using errcode='M4003'; end if;
 return new;
end $$;
revoke all on function public.mm_guard_coursework() from public,anon,authenticated;
drop trigger if exists mm_guard_coursework on public.mm_assessments;
create trigger mm_guard_coursework before update on public.mm_assessments
 for each row execute function public.mm_guard_coursework();

create or replace function public.mm_coursework(
 p_org uuid,p_assignment uuid,p_action text,p_version uuid default null,
 p_answer text default null,p_score integer default null,p_feedback text default null,p_page integer default 0
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); learner uuid; task public.mm_assessments;
 latest public.mm_coursework_versions; result jsonb; changed boolean:=false;
 reviewing boolean:=p_action in ('queue','mark','return');
begin
 if actor is null or not public.is_org_member(p_org) then
   raise exception 'Access denied' using errcode='42501'; end if;
 if p_action is null or p_action not in ('mine','submit','queue','mark','return')
   or p_page is null or p_page not between 0 and 100000 then
   raise exception 'Invalid request' using errcode='22023'; end if;
 -- Shared lock prevents concurrent publication, audience and deadline edits.
 select * into task from public.mm_assessments where id=p_assignment
   and organisation_id=p_org and status='published' for share;
 if not found or (task.course_id is not null and not exists(
   select from public.classes where id=task.course_id and organisation_id=p_org))
 then raise exception 'Unavailable assignment' using errcode='42501'; end if;
 if reviewing then
   if not (public.is_org_admin(p_org) or public.has_role(p_org,'academic_admin') or
     (task.course_id is not null and public.has_role(p_org,'teacher') and public.teaches_class(task.course_id)))
   then raise exception 'Staff access required' using errcode='42501'; end if;
   if p_action<>'queue' then
     select student_id into learner from public.mm_coursework_versions
      where id=p_version and assignment_id=p_assignment and organisation_id=p_org;
     if learner is null or learner=actor then raise exception 'Invalid review' using errcode='42501'; end if;
   end if;
 else
   if not public.has_role(p_org,'student') or
     (task.course_id is not null and not public.is_enrolled(task.course_id))
   then raise exception 'Student access required' using errcode='42501'; end if;
   learner:=actor;
 end if;

 if p_action in ('submit','mark','return') then
   -- Serialize only one learner's work. Re-read the latest version after waiting.
   perform pg_advisory_xact_lock(hashtextextended('work:'||p_assignment::text||learner::text,0));
   select * into latest from public.mm_coursework_versions
     where assignment_id=p_assignment and organisation_id=p_org and student_id=learner
     order by revision desc limit 1 for update;
   if p_action='submit' then
     if p_answer is null or p_answer !~ '[^[:space:]]' or length(p_answer)>12000 then
       raise exception 'Invalid answer' using errcode='22023'; end if;
     if latest.answer is distinct from p_answer then
       if latest.id is distinct from p_version or latest.state='marked' then
         raise exception 'Version changed or final' using errcode='M4001'; end if;
       if task.due_at is not null and clock_timestamp()>=task.due_at then
         raise exception 'Deadline passed' using errcode='M4002'; end if;
       insert into public.mm_coursework_versions(organisation_id,assignment_id,student_id,revision,answer)
         values(p_org,p_assignment,actor,coalesce(latest.revision,0)+1,p_answer) returning * into latest;
       changed:=true;
     end if;
   else
     if latest.id is distinct from p_version then raise exception 'Stale version' using errcode='M4001'; end if;
     if p_feedback is null or p_feedback !~ '[^[:space:]]' or length(p_feedback)>4000
       or (p_action='return' and p_score is not null)
       or (p_action='mark' and case when coalesce(task.total_marks,0)>0
          then p_score is null or p_score<0 or p_score>task.total_marks else p_score is not null end)
     then raise exception 'Invalid score or feedback' using errcode='22023'; end if;
     if latest.state=(case when p_action='mark' then 'marked' else 'returned' end)
        and latest.reviewer_id=actor and latest.score is not distinct from p_score and latest.feedback=p_feedback
     then return jsonb_build_object('saved',true); end if;
     if latest.state='marked' or (latest.state='returned' and p_action='return') then
       raise exception 'Already reviewed' using errcode='M4001'; end if;
     if p_action='return' and task.due_at is not null and clock_timestamp()>=task.due_at then
       raise exception 'Deadline passed' using errcode='M4002'; end if;
     update public.mm_coursework_versions set
       state=case when p_action='mark' then 'marked' else 'returned' end,
       revision_feedback=case when state='returned' then feedback end,
       reviewer_id=actor,reviewed_at=clock_timestamp(),score=p_score,feedback=p_feedback
       where id=p_version returning * into latest;
     changed:=true;
   end if;
   if changed then
     insert into public.mm_audit_logs(organisation_id,actor_id,action,entity,entity_id,details)
       values(p_org,actor,'coursework_'||latest.state,'mm_coursework_versions',latest.id,
         jsonb_build_object('assignment_id',p_assignment,'revision',latest.revision));
   end if;
   if reviewing then return jsonb_build_object('saved',true); end if;
 end if;

 if reviewing then
   select coalesce(jsonb_agg(x),'[]') into result from (
     select v.id,v.student_id,p.full_name as name,v.answer,v.revision,v.submitted_at,v.state,
            v.feedback,v.revision_feedback,v.score,v.reviewed_at
     from public.mm_coursework_versions v join public.profiles p on p.id=v.student_id
     where v.assignment_id=p_assignment and v.organisation_id=p_org and v.student_id<>actor
       and not exists(select from public.mm_coursework_versions n where n.assignment_id=p_assignment
         and n.student_id=v.student_id and n.revision>v.revision)
     order by v.student_id limit 21 offset p_page*20
   ) x;
 else
   select coalesce(jsonb_agg(x),'[]') into result from (
     select id,answer,revision,submitted_at,state,feedback,revision_feedback,score,reviewed_at
     from public.mm_coursework_versions where assignment_id=p_assignment and organisation_id=p_org
       and student_id=actor order by revision desc limit 11 offset p_page*10
   ) x;
 end if;
 return jsonb_build_object('title',task.name,'total',task.total_marks,'due',task.due_at,
   'closed',coalesce(clock_timestamp()>=task.due_at,false),'rows',result);
end $$;
revoke all on function public.mm_coursework(uuid,uuid,text,uuid,text,integer,text,integer) from public,anon,authenticated;
grant execute on function public.mm_coursework(uuid,uuid,text,uuid,text,integer,text,integer) to authenticated;

do $verify$
declare
 org uuid:=gen_random_uuid(); manager uuid:=gen_random_uuid(); tutor uuid:=gen_random_uuid();
 learner uuid:=gen_random_uuid(); peer uuid:=gen_random_uuid(); course uuid; work uuid;
 general uuid; first_id uuid; second_id uuid; result jsonb;
begin
 begin
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    select u,u::text||'@example.invalid',now(),'{}' from unnest(array[manager,tutor,learner,peer]) u;
  insert into public.organisations(id,name,slug) values(org,'Coursework test','test-'||org);
  insert into public.memberships(organisation_id,user_id,role) values
    (org,manager,'admin'),(org,tutor,'teacher'),(org,learner,'student'),(org,peer,'student');
  perform set_config('request.jwt.claim.sub',manager::text,true);
  set local role authenticated;
  course:=public.mentora_create_class_simple(org,'First','Physics');
  insert into public.enrolments(organisation_id,class_id,student_id,status)
    values(org,course,learner,'active'),(org,course,peer,'active');
  insert into public.mm_assessments(organisation_id,course_id,name,status,total_marks)
    values(org,course,'Practice','published',10) returning id into work;
  insert into public.mm_assessments(organisation_id,name,status,due_at)
    values(org,'General','published',now()-interval '1 hour') returning id into general;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  begin
    perform public.mm_coursework(org,general,'submit',null,'late');
    raise exception 'Late work accepted';
  exception when sqlstate 'M4002' then null; end;
  begin
    perform public.mm_coursework(org,work,'submit',null,'   ');
    raise exception 'Blank work accepted';
  exception when invalid_parameter_value then null; end;
  result:=public.mm_coursework(org,work,'submit',null,'First answer');
  first_id:=(result#>>'{rows,0,id}')::uuid;
  perform public.mm_coursework(org,work,'submit',null,'First answer');
  begin
    perform public.mm_coursework(org,work,'mark',first_id,null,10,'self');
    raise exception 'Self assessment accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.mm_coursework(gen_random_uuid(),work,'mine');
    raise exception 'Cross academy read';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  if public.mm_coursework(org,work,'mine')->'rows' is distinct from '[]'::jsonb then raise exception 'Peer read'; end if;
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  begin
    perform public.mm_coursework(org,work,'queue');
    raise exception 'Unassigned read';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  insert into public.class_teachers(organisation_id,class_id,teacher_id) values(org,course,tutor);
  begin
    update public.mm_assessments set total_marks=15 where id=work;
    raise exception 'Scale changed';
  exception when sqlstate 'M4003' then null; end;
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  if public.mm_coursework(org,work,'queue')#>>'{rows,0,answer}' is distinct from 'First answer'
    then raise exception 'Missing work'; end if;
  perform public.mm_coursework(org,work,'return',first_id,null,null,'Show steps');
  perform set_config('request.jwt.claim.sub',learner::text,true);
  result:=public.mm_coursework(org,work,'submit',first_id,'Second answer');
  second_id:=(result#>>'{rows,0,id}')::uuid;
  if jsonb_array_length(result->'rows')<>2 or result#>>'{rows,1,feedback}' is distinct from 'Show steps'
    then raise exception 'Lost revision'; end if;
  begin
    perform public.mm_coursework(org,work,'submit',first_id,'Stale');
    raise exception 'Stale submission accepted';
  exception when sqlstate 'M4001' then null; end;
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  begin
    perform public.mm_coursework(org,work,'mark',first_id,null,8,'Stale');
    raise exception 'Stale marking accepted';
  exception when sqlstate 'M4001' then null; end;
  begin
    perform public.mm_coursework(org,work,'mark',second_id,null,11,'Outside scale');
    raise exception 'Invalid score accepted';
  exception when invalid_parameter_value then null; end;
  perform public.mm_coursework(org,work,'mark',second_id,null,8,'Good');
  perform public.mm_coursework(org,work,'mark',second_id,null,8,'Good');
  perform set_config('request.jwt.claim.sub',learner::text,true);
  result:=public.mm_coursework(org,work,'mine');
  if result#>>'{rows,0,feedback}' is distinct from 'Good' or result#>>'{rows,0,score}' is distinct from '8'
    then raise exception 'Feedback missing'; end if;
  begin
    perform public.mm_coursework(org,work,'submit',second_id,'Too late');
    raise exception 'Final work overwritten';
  exception when sqlstate 'M4001' then null; end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  update public.mm_assessments set due_at=null where id=general;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  result:=public.mm_coursework(org,general,'submit',null,'General answer');
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.mm_coursework(org,general,'return',(result#>>'{rows,0,id}')::uuid,null,null,'Try again');
  perform public.mm_coursework(org,general,'mark',(result#>>'{rows,0,id}')::uuid,null,null,'Final comment');
  perform set_config('request.jwt.claim.sub',learner::text,true);
  result:=public.mm_coursework(org,general,'mine');
  if result#>>'{rows,0,revision_feedback}' is distinct from 'Try again'
    or result#>>'{rows,0,feedback}' is distinct from 'Final comment' then raise exception 'Lost feedback'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  update public.enrolments set status='paused' where student_id=learner and class_id=course;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  begin
    perform public.mm_coursework(org,work,'mine');
    raise exception 'Paused student access';
  exception when insufficient_privilege then null; end;
  reset role;
  update public.memberships set status='suspended' where user_id=tutor and organisation_id=org;
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  begin
    perform public.mm_coursework(org,work,'queue');
    raise exception 'Suspended teacher access';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.mm_audit_logs where entity_id in (first_id,second_id))<>4
     or has_table_privilege('authenticated','public.mm_coursework_versions','select,insert,update,delete')
     or has_function_privilege('anon','public.mm_coursework(uuid,uuid,text,uuid,text,integer,text,integer)','execute')
     then raise exception 'Audit or permissions failed'; end if;
  raise exception 'Rollback fixtures' using errcode='M4099';
 exception when sqlstate 'M4099' then null; end;
 if exists(select from public.organisations where id=org)
    or exists(select from auth.users where id in(manager,tutor,learner,peer))
    or exists(select from public.mm_coursework_versions where organisation_id=org)
    or exists(select from public.mm_audit_logs where organisation_id=org)
    then raise exception 'Fixture rollback failed'; end if;
 perform set_config('mentora.m4_work','passed',true);
end $verify$;
notify pgrst,'reload schema';
select true as submissions,true as resubmissions,true as marking_and_feedback,
 true as access_controls,true as fixtures_rolled_back
where current_setting('mentora.m4_work',true)='passed';
commit;
