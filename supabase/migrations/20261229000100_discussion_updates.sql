-- Project B, after communications. Keep decisions and receipts out of the public API.
begin;
set local lock_timeout='5s';
create table if not exists mentora_mail.decisions(
 id bigint generated always as identity primary key,
 org uuid not null, thread uuid not null, post uuid, actor uuid not null,
 action text not null, reason text, happened timestamptz not null default clock_timestamp()
);
create index if not exists forum_decisions_target on mentora_mail.decisions(org,thread,post,id desc);
create table if not exists mentora_mail.receipts(
 org uuid not null, address text not null, item uuid not null, revision text not null,
 opened timestamptz not null default clock_timestamp(), primary key(org,address,item)
);
revoke all on mentora_mail.decisions,mentora_mail.receipts from public,anon,authenticated;
alter table mentora_mail.decisions enable row level security;
alter table mentora_mail.receipts enable row level security;

-- Student reads include closed discussions. Moderators use the scoped RPC.
revoke insert,update,delete,truncate on public.mm_forum_threads,public.mm_forum_posts from public,anon,authenticated;
create or replace function public.mm_can_discuss(p_org uuid,p_course uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.has_role(p_org,'student') and not exists(
  select from public.memberships where organisation_id=p_org and user_id=auth.uid() and status<>'active')
 and (p_course is null or exists(select from public.enrolments e join public.classes c
   on c.id=e.class_id and c.organisation_id=e.organisation_id
   where e.organisation_id=p_org and e.class_id=p_course and e.student_id=auth.uid() and e.status='active'));
$$;
revoke all on function public.mm_can_discuss(uuid,uuid) from public,anon;
grant execute on function public.mm_can_discuss(uuid,uuid) to authenticated;
drop policy if exists discussion_visible on public.mm_forum_threads;
create policy discussion_visible on public.mm_forum_threads as restrictive for select to authenticated
 using(status in ('active','closed') and public.mm_can_discuss(organisation_id,course_id));
drop policy if exists discussion_student on public.mm_forum_threads;
create policy discussion_student on public.mm_forum_threads for select to authenticated
 using(status in ('active','closed') and public.mm_can_discuss(organisation_id,course_id));
drop policy if exists reply_visible on public.mm_forum_posts;
create policy reply_visible on public.mm_forum_posts as restrictive for select to authenticated
 using(status='active' and exists(select from public.mm_forum_threads t where t.id=thread_id
  and t.organisation_id=mm_forum_posts.organisation_id));
drop policy if exists reply_student on public.mm_forum_posts;
create policy reply_student on public.mm_forum_posts for select to authenticated
 using(status='active' and exists(select from public.mm_forum_threads t where t.id=thread_id
  and t.organisation_id=mm_forum_posts.organisation_id));

-- A report is pending until the next explicit decision on that same item.
create or replace function mentora_mail.pending(academy uuid,topic uuid,item uuid)
returns text language sql stable set search_path='' as $$
 select case when action='report' then reason end from mentora_mail.decisions
 where org=academy and thread=topic and post is not distinct from item
 and action in ('report','hide','restore','dismiss') order by id desc limit 1
$$;
revoke all on function mentora_mail.pending(uuid,uuid,uuid) from public,anon,authenticated;

create or replace function public.mm_discussion(p_org uuid,p_role text,p_action text,
 p_thread uuid default null,p_post uuid default null,p_course uuid default null,
 p_title text default null,p_text text default null,p_page integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); student boolean:=p_role='student'; t public.mm_forum_threads;
 state text; target uuid; rows_out jsonb; decision text;
begin
 if actor is null or p_role is null or p_role not in ('student','admin','super_admin','content_manager','teacher')
   or not exists(select from public.memberships where organisation_id=p_org and user_id=actor
     and role::text=p_role and status='active')
   or exists(select from public.memberships where organisation_id=p_org and user_id=actor and status<>'active')
 then raise insufficient_privilege; end if;
 if p_page is null or p_page not between 0 and 100000 then raise invalid_parameter_value; end if;
 if p_action='list' and not student and p_thread is null then
   select coalesce(jsonb_agg(x),'[]') into rows_out from (
    select f.id,f.name,f.status,c.name as course,f.created_at,
     (mentora_mail.pending(p_org,f.id,null) is not null or exists(
        select from public.mm_forum_posts r where r.thread_id=f.id and r.organisation_id=p_org
         and mentora_mail.pending(p_org,f.id,r.id) is not null)) as reported
    from public.mm_forum_threads f left join public.classes c on c.id=f.course_id and c.organisation_id=p_org
    where f.organisation_id=p_org and (p_role<>'teacher' or exists(
     select from public.class_teachers ct where ct.class_id=c.id and ct.organisation_id=p_org and ct.teacher_id=actor))
    order by reported desc,f.created_at desc,f.id limit 21 offset 20*p_page
   ) x;
   return jsonb_build_object('rows',rows_out);
 end if;
 if p_action='create' then
   if not student or p_thread is not null or p_post is not null or not public.mm_can_discuss(p_org,p_course)
    then raise insufficient_privilege; end if;
   if p_title is null or length(btrim(p_title)) not between 3 and 180 or p_title !~ '[^[:space:]]'
     or p_text is null or length(btrim(p_text)) not between 5 and 3000 or p_text !~ '[^[:space:]]'
    then raise invalid_parameter_value; end if;
   insert into public.mm_forum_threads(organisation_id,student_id,course_id,name,description,status)
    values(p_org,actor,p_course,btrim(p_title),btrim(p_text),'active') returning id into target;
   insert into public.mm_student_activity(organisation_id,student_id,action,resource_type,resource_id)
    values(p_org,actor,'forum_thread_create','forum_thread',target);
   return jsonb_build_object('id',target);
 end if;
 -- Serialize replies and moderation against the same thread.
 select * into t from public.mm_forum_threads where id=p_thread and organisation_id=p_org for update;
 if not found or (student and (t.status not in ('active','closed') or not public.mm_can_discuss(p_org,t.course_id)))
   or (p_role='teacher' and not exists(select from public.class_teachers
     where organisation_id=p_org and class_id=t.course_id and teacher_id=actor))
 then raise insufficient_privilege; end if;
 if p_action='review' and not student then
   select coalesce(jsonb_agg(x),'[]') into rows_out from (
    select r.id,r.content,r.status,r.created_at,r.author_role,mentora_mail.pending(p_org,t.id,r.id) as report
    from public.mm_forum_posts r where r.thread_id=t.id and r.organisation_id=p_org
    order by (mentora_mail.pending(p_org,t.id,r.id) is not null) desc,r.created_at desc,r.id limit 21 offset 20*p_page
   ) x;
   return jsonb_build_object('id',t.id,'name',t.name,'description',t.description,'status',t.status,
    'report',mentora_mail.pending(p_org,t.id,null),'rows',rows_out);
 end if;
 if p_action='reply' and p_post is null then
   if t.status<>'active' or p_role='content_manager' then raise insufficient_privilege; end if;
   if p_text is null or length(btrim(p_text)) not between 2 and 3000 or p_text !~ '[^[:space:]]'
    then raise invalid_parameter_value; end if;
   insert into public.mm_forum_posts(organisation_id,thread_id,author_id,content)
    values(p_org,t.id,actor,btrim(p_text)) returning id into target;
   if student then
    insert into public.mm_student_activity(organisation_id,student_id,action,resource_type,resource_id)
     values(p_org,actor,'forum_post_create','forum_post',target);
   end if;
   return jsonb_build_object('id',target);
 end if;
 state:=t.status;
 if p_post is not null then
   select status into state from public.mm_forum_posts where id=p_post and thread_id=t.id and organisation_id=p_org for update;
   if not found then raise insufficient_privilege; end if;
 end if;
 if p_action='report' and student and state in ('active','closed') then
   if mentora_mail.pending(p_org,t.id,p_post) is not null then return '{"ok":true}'; end if;
 elsif student then raise insufficient_privilege;
 elsif p_action='close' and p_post is null and state='active' then decision:='closed';
 elsif p_action='reopen' and p_post is null and state='closed' then decision:='active';
 elsif p_action='hide' and state in ('active','closed','flagged') then decision:='hidden';
 elsif p_action='restore' and state='hidden' then
   -- A previously closed topic must not reopen when restored.
   decision:=case when p_post is null then 'closed' else 'active' end;
 elsif p_action='dismiss' and mentora_mail.pending(p_org,t.id,p_post) is not null then decision:=null;
 else raise invalid_parameter_value; end if;
 if p_text is null or length(btrim(p_text)) not between 3 and 500 or p_text !~ '[^[:space:]]'
  then raise invalid_parameter_value; end if;
 if decision is not null then
   if p_post is null then update public.mm_forum_threads set status=decision where id=t.id;
   else update public.mm_forum_posts set status=decision where id=p_post; end if;
 end if;
 insert into mentora_mail.decisions(org,thread,post,actor,action,reason)
  values(p_org,t.id,p_post,actor,p_action,btrim(p_text));
 return '{"ok":true}';
end $$;
revoke all on function public.mm_discussion(uuid,text,text,uuid,uuid,uuid,text,text,integer) from public,anon;
grant execute on function public.mm_discussion(uuid,text,text,uuid,uuid,uuid,text,text,integer) to authenticated;

-- Reuse the inbox's current audience, publication window and verified learner selection.
create or replace function public.mm_updates(p_org uuid,p_role text,p_link uuid default null,p_item uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 mail jsonb; academy uuid:=p_org; mailbox text; updates jsonb; revision_key text;
begin
 mail:=public.mm_inbox(p_org,p_role,p_link);
 if p_role='parent' then
   select organisation_id into academy from public.guardianships where id=p_link and parent_id=auth.uid() and verified;
 end if;
 select b.address into mailbox from mentora_mail.boxes(academy) b where b.person=auth.uid()
  and b.kind=p_role and (p_role<>'parent' or b.box=p_link);
 if not found then raise insufficient_privilege; end if;
 -- Do not copy reply text into notifications. Recheck thread visibility on every read.
 with items as (
  select (n->>'id')::uuid id,'announcement' kind,n->>'name' title,null::uuid topic,
   (n->>'published')::timestamptz created,md5(n::text) revision
  from jsonb_array_elements(mail->'notices') n
  union all
  select r.id,'reply',t.name,t.id,r.created_at,'reply'
  from public.mm_forum_posts r join public.mm_forum_threads t on t.id=r.thread_id
  where p_role='student' and t.student_id=auth.uid() and r.author_id<>auth.uid()
   and t.organisation_id=academy and r.organisation_id=academy and r.status='active'
   and t.status in ('active','closed') and public.mm_can_discuss(academy,t.course_id)
 )
 select coalesce(jsonb_agg(i order by i.created desc,i.id),'[]') into updates from items i
 where not exists(select from mentora_mail.receipts a where a.org=academy and a.address=mailbox
  and a.item=i.id and a.revision=i.revision);
 if p_item is not null then
   select u->>'revision' into revision_key from jsonb_array_elements(updates) u where u->>'id'=p_item::text;
   if not found then raise insufficient_privilege; end if;
   insert into mentora_mail.receipts(org,address,item,revision) values(academy,mailbox,p_item,revision_key)
     on conflict(org,address,item) do update set revision=excluded.revision,opened=clock_timestamp();
   select coalesce(jsonb_agg(u),'[]') into updates from jsonb_array_elements(updates) u where u->>'id'<>p_item::text;
 end if;
 return jsonb_build_object('messages',mail->'unread','count',jsonb_array_length(updates),
  'items',(select coalesce(jsonb_agg(v-'revision'),'[]') from (select v from jsonb_array_elements(updates) v limit 20) visible));
end $$;
revoke all on function public.mm_updates(uuid,text,uuid,uuid) from public,anon;
grant execute on function public.mm_updates(uuid,text,uuid,uuid) to authenticated;

do $verify$
declare
 academy uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); principal uuid:=gen_random_uuid();
 learner uuid:=gen_random_uuid(); tutor uuid:=gen_random_uuid(); peer uuid:=gen_random_uuid();
 course uuid; topic uuid; msg uuid; notice uuid; result jsonb;
begin
 begin
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    select u,u::text||'@example.invalid',now(),'{}' from unnest(array[principal,learner,tutor,peer]) u;
  insert into public.organisations(id,name,slug) values(academy,'First','test-'||academy),(other,'Second','test-'||other);
  insert into public.memberships(organisation_id,user_id,role) values
   (academy,principal,'admin'),(academy,tutor,'teacher'),(academy,learner,'student'),
   (other,learner,'student'),(academy,peer,'student');
  perform set_config('request.jwt.claim.sub',principal::text,true);
  set local role authenticated;
  course:=public.mentora_create_class_simple(academy,'Physics','Physics');
  insert into public.enrolments(organisation_id,class_id,student_id,status) values(academy,course,learner,'active');
  insert into public.mm_announcements(organisation_id,class_id,name,status,audience)
    values(academy,course,'Read me','published','students') returning id into notice;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  topic:=(public.mm_discussion(academy,'student','create',p_course=>course,p_title=>'Motion',p_text=>'Question') ->>'id')::uuid;
  if not exists(select from public.mm_forum_threads where id=topic) then raise exception 'Missing topic'; end if;
  if public.mm_updates(academy,'student')->>'count' is distinct from '1'
   then raise exception 'Missing notice'; end if;
  perform public.mm_updates(academy,'student',null,notice);
  if public.mm_updates(academy,'student')->>'count' is distinct from '0' then raise exception 'Read state'; end if;
  begin
   perform public.mm_discussion(other,'student','reply',topic,p_text=>'Cross academy');
   raise exception 'Academy leak';
  exception when insufficient_privilege then null; end;
  begin
   perform public.mm_discussion(academy,'student','hide',topic,p_text=>'Forbidden');
   raise exception 'Role bypass';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  if exists(select from public.mm_forum_threads where id=topic) then raise exception 'Class leak'; end if;
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  begin
   perform public.mm_discussion(academy,'teacher','review',topic);
   raise exception 'Unassigned teacher';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',principal::text,true);
  insert into public.class_teachers(organisation_id,class_id,teacher_id) values(academy,course,tutor);
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  msg:=(public.mm_discussion(academy,'teacher','reply',topic,p_text=>'Answer')->>'id')::uuid;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  if public.mm_updates(academy,'student')#>>'{items,0,id}' is distinct from msg::text then raise exception 'Reply notification'; end if;
  perform public.mm_discussion(academy,'student','report',topic,msg,p_text=>'Check this');
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  result:=public.mm_discussion(academy,'teacher','review',topic);
  if result#>>'{rows,0,report}' is distinct from 'Check this' then raise exception 'Missing report'; end if;
  perform public.mm_discussion(academy,'teacher','hide',topic,msg,p_text=>'Off topic');
  perform set_config('request.jwt.claim.sub',learner::text,true);
  if exists(select from public.mm_forum_posts where id=msg) or public.mm_updates(academy,'student')->>'count'<>'0'
   then raise exception 'Hidden reply exposed'; end if;
  perform set_config('request.jwt.claim.sub',principal::text,true);
  perform public.mm_discussion(academy,'admin','restore',topic,msg,p_text=>'Reviewed');
  perform public.mm_discussion(academy,'admin','close',topic,p_text=>'Resolved');
  perform set_config('request.jwt.claim.sub',learner::text,true);
  if not exists(select from public.mm_forum_posts where id=msg) then raise exception 'Missing restored reply'; end if;
  begin
   perform public.mm_discussion(academy,'student','reply',topic,p_text=>'Too late');
   raise exception 'Closed reply';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',principal::text,true);
  perform public.mm_discussion(academy,'admin','hide',topic,p_text=>'Review');
  perform public.mm_discussion(academy,'admin','restore',topic,p_text=>'Checked');
  if public.mm_discussion(academy,'admin','review',topic)->>'status' is distinct from 'closed'
   then raise exception 'Unexpected reopening'; end if;
  perform public.mm_discussion(academy,'admin','reopen',topic,p_text=>'Continue');
  reset role;
  if (select count(*) from mentora_mail.decisions where org=academy)<>7
    or has_table_privilege('authenticated','public.mm_forum_posts','insert,update,delete')
    or has_table_privilege('authenticated','public.mm_forum_threads','insert,update,delete')
    or has_function_privilege('anon','public.mm_updates(uuid,text,uuid,uuid)','execute')
   then raise exception 'Audit or permissions'; end if;
  update public.memberships set status='suspended' where user_id=learner and organisation_id=academy;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  set local role authenticated;
  begin
   perform public.mm_updates(academy,'student');
   raise exception 'Suspension bypass';
  exception when insufficient_privilege then null; end;
  raise exception 'Rollback fixtures' using errcode='M4099';
 exception when sqlstate 'M4099' then null; end;
 if exists(select from auth.users where id in(principal,learner,tutor,peer))
   or exists(select from public.organisations where id in(academy,other))
   or exists(select from mentora_mail.decisions where org=academy)
   or exists(select from mentora_mail.receipts where org=academy) then raise exception 'Rollback failed'; end if;
 perform set_config('mentora.discussion','passed',true);
end $verify$;
notify pgrst,'reload schema';
select true as moderation,true as class_scope,true as notifications,true as audit,true as fixtures_rolled_back
 where current_setting('mentora.discussion',true)='passed';
commit;
