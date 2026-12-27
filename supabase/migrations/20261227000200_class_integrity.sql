-- Project B only. No backfill and no automatic teaching grants from tutor_id.
begin;
set local lock_timeout='5s';

create or replace function public.mm_check_class_links()
returns trigger language plpgsql security definer set search_path='' as $$
declare tutor uuid;
begin
  if tg_op='UPDATE' and new.organisation_id is distinct from old.organisation_id then
    raise exception 'Cannot transfer academic records between academies' using errcode='M3101';
  end if;
  if tg_table_name='classes' then
    if tg_op='INSERT' or (new.subject_id,new.syllabus_version_id) is distinct from
      (old.subject_id,old.syllabus_version_id) then
      perform 1 from public.subjects s join public.syllabus_versions v on v.subject_id=s.id
        where s.id=new.subject_id and s.organisation_id=new.organisation_id
        and v.id=new.syllabus_version_id and v.organisation_id=new.organisation_id
        and v.status='published' for share of s,v;
      if not found then
        raise exception 'Choose a published syllabus for this subject and academy' using errcode='M3101';
      end if;
    end if;
    if tg_op='UPDATE' and new.tutor_id is not distinct from old.tutor_id then return new; end if;
    tutor:=new.tutor_id;
  elsif tg_table_name='class_teachers' then
    perform 1 from public.classes where id=new.class_id and organisation_id=new.organisation_id for share;
    if not found then raise exception 'Class unavailable' using errcode='M3101'; end if;
    tutor:=new.teacher_id;
  end if;
  if tutor is not null then
    perform 1 from public.memberships where organisation_id=new.organisation_id and user_id=tutor
      and role='teacher' and status='active' for share;
    if not found or exists(select 1 from public.memberships where organisation_id=new.organisation_id
        and user_id=tutor and status<>'active') then
      raise exception 'Active academy teacher required' using errcode='M3102';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.mm_check_class_links() from public,anon,authenticated;
create or replace trigger mm_check_class_links before insert or update on public.classes
  for each row execute function public.mm_check_class_links();
create or replace trigger mm_check_class_links before insert or update on public.class_teachers
  for each row execute function public.mm_check_class_links();

-- Prevent a later edit to the parent records from invalidating a class link.
create or replace function public.mm_keep_academic_scope()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and new.organisation_id is distinct from old.organisation_id then
    raise exception 'Cannot transfer academic records between academies' using errcode='M3101';
  end if;
  if tg_table_name='syllabus_versions' then
    if tg_op='UPDATE' and new.subject_id is distinct from old.subject_id and
      exists(select 1 from public.classes where syllabus_version_id=old.id) then
      raise exception 'Syllabus already used by a class' using errcode='M3101';
    end if;
    perform 1 from public.subjects where id=new.subject_id and organisation_id=new.organisation_id for share;
    if not found then raise exception 'Subject unavailable' using errcode='M3101'; end if;
  end if;
  return new;
end $$;
revoke all on function public.mm_keep_academic_scope() from public,anon,authenticated;
create or replace trigger mm_keep_academic_scope before update of organisation_id on public.subjects
  for each row execute function public.mm_keep_academic_scope();
create or replace trigger mm_keep_academic_scope before insert or update of organisation_id,subject_id on public.syllabus_versions
  for each row execute function public.mm_keep_academic_scope();

CREATE OR REPLACE FUNCTION public.mentora_create_class_simple(p_org uuid, p_name text, p_subject_name text, p_term text DEFAULT NULL::text, p_options jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_board uuid; v_qualification uuid; v_subject uuid; v_version uuid; v_class uuid; v_tutor uuid;
 v_rate numeric; v_discount numeric; v_status text;
begin
 if not public.mm_has_permission(p_org,'courses','write') then raise exception 'Academic administration required' using errcode='42501'; end if;
 if nullif(btrim(p_name),'') is null or length(p_name)>150 or nullif(btrim(p_subject_name),'') is null or length(p_subject_name)>100 then raise exception 'Valid class and subject names required'; end if;
 perform 1 from public.organisations where id=p_org for update;
 v_tutor:=nullif(p_options->>'tutor_id','')::uuid;
 if v_tutor is not null and not exists(select 1 from public.memberships where organisation_id=p_org and user_id=v_tutor and role='teacher' and status='active') then raise exception 'Tutor must belong to this academy' using errcode='M3102'; end if;
 v_rate:=coalesce((p_options->>'rate_per_lesson')::numeric,0); v_discount:=coalesce((p_options->>'discount_amount')::numeric,0);
 if v_rate<0 or v_discount<0 or v_discount>v_rate then raise exception 'Invalid class pricing'; end if;
 v_status:=coalesce(p_options->>'status','active');
 if v_status not in ('active','inactive','draft','published','archived') then raise exception 'Invalid class status'; end if;
 begin
   select id into strict v_subject from public.subjects
     where organisation_id=p_org and lower(btrim(name))=lower(btrim(p_subject_name)) for share;
 exception when no_data_found then v_subject:=null;
   when too_many_rows then raise exception 'Ambiguous subject name' using errcode='M3103';
 end;
 if v_subject is null then
   insert into public.boards(organisation_id,name) values(p_org,'Mentora') on conflict(organisation_id,name) do update set name=excluded.name returning id into v_board;
   insert into public.qualifications(organisation_id,board_id,name) values(p_org,v_board,'General') on conflict(board_id,name) do update set name=excluded.name returning id into v_qualification;
   insert into public.subjects(organisation_id,qualification_id,name,syllabus_code) values(p_org,v_qualification,btrim(p_subject_name),'M-'||substr(md5(lower(btrim(p_subject_name))),1,16)) returning id into v_subject;
 end if;
 select id into v_version from public.syllabus_versions where subject_id=v_subject and organisation_id=p_org
   and status='published' order by created_at desc,id desc limit 1;
 if v_version is null and exists(select 1 from public.syllabus_versions where subject_id=v_subject and organisation_id=p_org)
   then raise exception 'Publish a syllabus before creating this class' using errcode='M3101'; end if;
 if v_version is null then
   insert into public.syllabus_versions(organisation_id,subject_id,label,status) values(p_org,v_subject,'Current','published') returning id into v_version;
 end if;
 insert into public.classes(organisation_id,subject_id,syllabus_version_id,name,term,tutor_id,zoom_account,course_type,announcement,rate_per_lesson,discount_amount,display_order,status,image_path)
 values(p_org,v_subject,v_version,btrim(p_name),left(p_term,150),v_tutor,left(p_options->>'zoom_account',200),left(p_options->>'course_type',50),left(p_options->>'announcement',5000),v_rate,v_discount,coalesce((p_options->>'display_order')::integer,0),v_status,p_options->>'image_path') returning id into v_class;
 insert into public.mm_audit_logs(organisation_id,actor_id,action,entity,entity_id) values(p_org,auth.uid(),'class_created','class',v_class);
 return v_class;
end; $function$;
revoke all on function public.mentora_create_class_simple(uuid,text,text,text,jsonb) from public,anon;
grant execute on function public.mentora_create_class_simple(uuid,text,text,text,jsonb) to authenticated;

do $verify$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid();
 tutor uuid:=gen_random_uuid(); course uuid; second_course uuid; foreign_course uuid;
 subject uuid; version_id uuid; qualification uuid; second_subject uuid;
begin
 begin
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    select u,u::text||'@example.invalid',now(),'{}' from unnest(array[owner_id,tutor]) u;
  insert into public.organisations(id,name,slug) values(a,'First','test-'||a),(b,'Second','test-'||b);
  insert into public.memberships(organisation_id,user_id,role) values
    (a,owner_id,'admin'),(b,owner_id,'admin'),(a,tutor,'teacher');
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  course:=public.mentora_create_class_simple(a,'First','Physics','Batch A',jsonb_build_object('tutor_id',tutor));
  foreign_course:=public.mentora_create_class_simple(b,'Second','Physics');
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  if public.teaches_class(course) then raise exception 'Lead label granted access'; end if;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  begin
    insert into public.class_teachers(organisation_id,class_id,teacher_id) values(a,foreign_course,tutor);
    raise exception 'Cross-academy assignment accepted';
  exception when sqlstate 'M3101' then null; end;
  begin
    update public.classes set tutor_id=tutor where id=foreign_course;
    raise exception 'Cross-academy tutor accepted';
  exception when sqlstate 'M3102' then null; end;
  insert into public.invite_codes(organisation_id,role,code,class_id,uses_left,created_by)
    values(a,'teacher',course::text,course,1,owner_id);
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  perform public.redeem_invite(course::text);
  if not public.teaches_class(course) or public.teaches_class(foreign_course) then raise exception 'Assignment scope failed'; end if;
  reset role;
  update public.memberships set status='suspended' where user_id=tutor and organisation_id=a;
  if public.teaches_class(course) then raise exception 'Suspended teacher retained access'; end if;
  select subject_id into strict subject from public.classes where id=course and term='Batch A';
  select qualification_id into strict qualification from public.subjects where id=subject;
  insert into public.syllabus_versions(organisation_id,subject_id,label,status,created_at)
    values(a,subject,'Second','published',now()+interval '1 day') returning id into version_id;
  insert into public.syllabus_versions(organisation_id,subject_id,label,status,created_at)
    values(a,subject,'Future','draft',now()+interval '2 days');
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  set local role authenticated;
  second_course:=public.mentora_create_class_simple(a,'Next','physics','Batch B');
  if not exists(select 1 from public.classes where id=second_course and syllabus_version_id=version_id
    and subject_id=subject and term='Batch B') then raise exception 'Wrong syllabus or batch'; end if;
  begin
    update public.classes set syllabus_version_id=version_id where id=foreign_course;
    raise exception 'Syllabus from another academy accepted';
  exception when sqlstate 'M3101' then null; end;
  begin
    insert into public.class_teachers(organisation_id,class_id,teacher_id) values(a,second_course,tutor);
    raise exception 'Suspended assignment accepted';
  exception when sqlstate 'M3102' then null; end;
  reset role;
  insert into public.subjects(organisation_id,qualification_id,name,syllabus_code)
    values(a,qualification,'Physics','ALT') returning id into second_subject;
  begin
    update public.syllabus_versions set subject_id=second_subject where id=version_id;
    raise exception 'In-use syllabus reassigned';
  exception when sqlstate 'M3101' then null; end;
  begin
    perform public.mentora_create_class_simple(a,'Ambiguous','Physics');
    raise exception 'Ambiguous subject accepted';
  exception when sqlstate 'M3103' then null; end;
  update public.subjects set name='Draft only' where id=second_subject;
  insert into public.syllabus_versions(organisation_id,subject_id,label,status)
    values(a,second_subject,'Unpublished','draft');
  begin
    perform public.mentora_create_class_simple(a,'Premature','Draft only');
    raise exception 'Draft syllabus accepted';
  exception when sqlstate 'M3101' then null; end;
  raise exception 'Rollback class fixtures' using errcode='M3199';
 exception when sqlstate 'M3199' then null; end;
 if exists(select 1 from public.organisations where id in (a,b))
   or exists(select 1 from auth.users where id in (owner_id,tutor))
   or exists(select 1 from public.classes where organisation_id in (a,b))
   or exists(select 1 from public.mm_audit_logs where organisation_id in (a,b))
   then raise exception 'Fixture rollback failed'; end if;
 perform set_config('mentora.m3_class_check','passed',true);
end $verify$;
notify pgrst,'reload schema';
select true as subject_and_syllabus,true as batch_mapping,true as teacher_scope,true as fixtures_rolled_back
where current_setting('mentora.m3_class_check',true)='passed';
commit;
