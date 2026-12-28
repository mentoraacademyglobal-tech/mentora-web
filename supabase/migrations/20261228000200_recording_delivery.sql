-- Project B only. Retain staff preview and require a deliverable source for learners.
begin;
create or replace function public.mentora_learner_recording(rid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
   select from public.recordings r
   join public.classes c on c.id=r.class_id and c.organisation_id=r.organisation_id
   where r.id=rid and r.status='published' and public.has_role(r.organisation_id,'student')
       and exists (select from public.recording_sources s
                   where s.recording_id=r.id and s.organisation_id=r.organisation_id)
       and (public.is_enrolled(c.id) or exists (
         select from public.mm_recording_entitlements e
         where e.recording_id=r.id and e.organisation_id=r.organisation_id
           and e.student_id=auth.uid() and e.revoked_at is null
           and (e.expires_at is null or e.expires_at>now())
       ))
 );
$$;

revoke all on function public.mentora_learner_recording(uuid) from public,anon,authenticated;

create or replace function public.can_view_recording(rid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.mentora_learner_recording(rid) or exists (
   select from public.recordings r join public.classes c on c.id=r.class_id and c.organisation_id=r.organisation_id
   where r.id=rid and public.is_org_member(r.organisation_id) and public.can_manage_recording(rid)
 );
$$;

create or replace function public.get_recording_playback(p_recording uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 viewer uuid:=auth.uid();
 lesson record;
begin
 select r.organisation_id,r.title,s.youtube_video_id,p.last_position_seconds,p.completed into lesson
 from public.recordings r
 join public.recording_sources s on s.recording_id=r.id and s.organisation_id=r.organisation_id
 left join public.recording_progress p on p.recording_id=r.id and p.organisation_id=r.organisation_id and p.user_id=viewer
 where r.id=p_recording and case when public.has_role(r.organisation_id,'student')
   then public.mentora_learner_recording(r.id) else public.can_view_recording(r.id) end;
 if not found or viewer is null then raise insufficient_privilege; end if;
 -- An authorized source request is a view, never proof of completion.
 if public.has_role(lesson.organisation_id,'student') then
   insert into public.mm_student_activity(organisation_id,student_id,action,resource_type,resource_id,metadata)
   values(lesson.organisation_id,viewer,'recording_view','recording',p_recording::text,
          jsonb_build_object('title',lesson.title,'timestamp',now()));
 end if;
 return jsonb_build_object('video_id',lesson.youtube_video_id,
   'resume_at',coalesce(lesson.last_position_seconds,0),'completed',coalesce(lesson.completed,false));
end $$;

create or replace function public.save_recording_progress(p_recording uuid,p_seconds integer,p_completed boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare
 org uuid;
begin
 select organisation_id into org from public.recordings
 where id=p_recording and public.mentora_learner_recording(id);
 if not found then raise insufficient_privilege; end if;
 if p_seconds is null or p_seconds not between 0 and 86400 or p_completed is null
    or (p_completed and p_seconds=0) then raise invalid_parameter_value; end if;
 insert into public.recording_progress as prior
   (user_id,recording_id,organisation_id,last_position_seconds,completed,completed_at)
 values(auth.uid(),p_recording,org,p_seconds,p_completed,case when p_completed then now() end)
 on conflict(user_id,recording_id) do update set
   last_position_seconds=excluded.last_position_seconds,
   completed=prior.completed or excluded.completed,
   completed_at=coalesce(prior.completed_at,excluded.completed_at),updated_at=now()
 where prior.organisation_id=excluded.organisation_id;
 if not found then raise insufficient_privilege; end if;
end $$;
revoke insert,update,delete on public.recording_progress from public,anon,authenticated;
revoke execute on function public.get_recording_playback(uuid),public.save_recording_progress(uuid,integer,boolean) from public,anon;
grant execute on function public.get_recording_playback(uuid),public.save_recording_progress(uuid,integer,boolean) to authenticated;

do $verify$
declare
 org uuid:=gen_random_uuid(); manager uuid:=gen_random_uuid(); learner uuid:=gen_random_uuid();
 peer uuid:=gen_random_uuid(); course uuid; video uuid; stamp timestamptz; state text;
begin
 begin
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    select u,u::text||'@example.invalid',now(),'{}' from unnest(array[manager,learner,peer]) u;
  insert into public.organisations(id,name,slug) values(org,'Recording test','test-'||org);
  insert into public.memberships(organisation_id,user_id,role) values
    (org,manager,'admin'),(org,learner,'student'),(org,peer,'student');
  perform set_config('request.jwt.claim.sub',manager::text,true);
  set local role authenticated;
  course:=public.mentora_create_class_simple(org,'First','Physics');
  insert into public.enrolments(organisation_id,class_id,student_id,status) values(org,course,learner,'active');
  insert into public.recordings(organisation_id,class_id,title,status,created_by,duration_seconds)
    values(org,course,'Test lesson','draft',manager,100) returning id into video;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  if public.can_view_recording(video) then raise exception 'Draft visible'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  update public.recordings set status='published' where id=video;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  if public.can_view_recording(video) then raise exception 'Missing source visible'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  insert into public.recording_sources(organisation_id,recording_id,youtube_video_id) values(org,video,'test-id-001');
  update public.recordings set status='draft' where id=video;
  if not public.can_view_recording(video) then raise exception 'Manager lost preview'; end if;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  if public.can_view_recording(video) then raise exception 'Draft with source visible'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  update public.recordings set status='published' where id=video;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  if exists(select from public.recording_sources where recording_id=video) then raise exception 'Source exposed'; end if;
  if public.get_recording_playback(video)->>'video_id' is distinct from 'test-id-001' then raise exception 'Playback failed'; end if;
  perform public.save_recording_progress(video,95,true);
  select completed_at into stamp from public.recording_progress where recording_id=video;
  perform public.save_recording_progress(video,95,true);
  perform public.save_recording_progress(video,12,false);
  if stamp is null or not exists(select from public.recording_progress where recording_id=video and completed_at=stamp)
    or not (public.get_recording_playback(video) @> '{"completed":true,"resume_at":12}')
    then raise exception 'Rewind lost completion'; end if;
  begin
   perform public.save_recording_progress(video,-1,false);
   raise exception 'Negative time accepted';
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  if exists(select from public.recording_progress where recording_id=video) then raise exception 'Peer progress visible'; end if;
  reset role;
  update public.enrolments set status='paused' where student_id=learner and class_id=course;
  foreach state in array array['peer','paused','expired','pass','revoked','dual','suspended','draft'] loop
   if state='paused' then perform set_config('request.jwt.claim.sub',learner::text,true);
   elsif state='expired' then
    insert into public.mm_recording_entitlements(organisation_id,student_id,recording_id,expires_at)
     values(org,learner,video,now()-interval '1 minute');
   elsif state='pass' then update public.mm_recording_entitlements set expires_at=null where recording_id=video;
   elsif state='revoked' then update public.mm_recording_entitlements set revoked_at=now() where recording_id=video;
   elsif state='dual' then
    insert into public.memberships(organisation_id,user_id,role) values(org,learner,'admin');
   elsif state='suspended' then
    update public.mm_recording_entitlements set revoked_at=null where recording_id=video;
    update public.memberships set status='suspended' where user_id=learner and organisation_id=org;
   elsif state='draft' then
    update public.memberships set status='active' where user_id=learner and organisation_id=org;
    update public.recordings set status='draft' where id=video;
   end if;
   set local role authenticated;
   if state='pass' then
    perform public.get_recording_playback(video);
    perform public.save_recording_progress(video,20,false);
   else
    begin
     perform public.get_recording_playback(video);
     raise exception 'Unexpected playback %',state;
    exception when insufficient_privilege then null; end;
    begin
     perform public.save_recording_progress(video,50,false);
     raise exception 'Unexpected save %',state;
    exception when insufficient_privilege then null; end;
   end if;
   reset role;
  end loop;
  if (select count(*) from public.mm_student_activity where resource_id=video::text and action='recording_completed')<>1
    or (select count(*) from public.mm_student_activity where resource_id=video::text and action='recording_view')<>3
    or has_table_privilege('authenticated','public.recording_progress','insert,update,delete')
    or has_function_privilege('anon','public.get_recording_playback(uuid)','execute')
    or has_function_privilege('anon','public.save_recording_progress(uuid,integer,boolean)','execute')
    or has_function_privilege('authenticated','public.mentora_learner_recording(uuid)','execute')
    then raise exception 'Unexpected activity or grants'; end if;
  raise exception 'Rollback fixtures' using errcode='M4099';
 exception when sqlstate 'M4099' then null; end;
 if exists(select from auth.users where id in(manager,learner,peer))
    or exists(select from public.organisations where id=org)
    or exists(select from public.recording_progress where organisation_id=org)
    or exists(select from public.mm_student_activity where organisation_id=org)
    then raise exception 'Fixture rollback failed'; end if;
 perform set_config('mentora.m4_delivery','passed',true);
end $verify$;
notify pgrst,'reload schema';
select true as recording_delivery,true as sticky_progress,true as entitlement_scope,
 true as activity_audit,true as fixtures_rolled_back
where current_setting('mentora.m4_delivery',true)='passed';
commit;
