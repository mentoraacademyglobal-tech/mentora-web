-- Project B only, after guardian progress. No external delivery.
begin;
set local lock_timeout='5s';

create or replace function public.mm_check_notice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.audience not in ('all','students','parents','teachers','admins')
    or new.status not in ('draft','published','archived')
    or new.name !~ '[^[:space:]]' or length(new.name)>200
    or (tg_op='UPDATE' and new.organisation_id<>old.organisation_id)
    or (new.class_id is not null and not exists(
       select from public.classes where id=new.class_id and organisation_id=new.organisation_id))
 then raise invalid_parameter_value; end if;
 return new;
end $$;
revoke all on function public.mm_check_notice() from public,anon,authenticated;
create or replace trigger mm_check_notice before insert or update on public.mm_announcements
 for each row execute function public.mm_check_notice();

create schema if not exists mentora_mail;
revoke all on schema mentora_mail from public,anon,authenticated;
create table if not exists mentora_mail.messages(
 id uuid primary key default gen_random_uuid(),
 org uuid not null references public.organisations(id),
 sender text not null, recipient text not null, nonce uuid not null,
 body text not null check(length(body)<=2000 and body ~ '[^[:space:]]'),
 sent timestamptz not null default clock_timestamp(), opened timestamptz,
 unique(org,sender,nonce),check(sender<>recipient)
);
alter table mentora_mail.messages enable row level security;
revoke all on mentora_mail.messages from public,anon,authenticated;
create index if not exists mail_received on mentora_mail.messages(org,recipient,sent desc);
create index if not exists mail_sent on mentora_mail.messages(org,sender,sent desc);

-- Bind stored conversations to the person, role and link even if a membership is reassigned.
create or replace function mentora_mail.boxes(academy uuid)
returns table(box uuid,person uuid,kind text,learner uuid,label text,address text)
language sql stable set search_path='' as $$
 with active as (
  select m.id,m.user_id,m.role::text as kind,coalesce(nullif(btrim(p.full_name),''),'Member') as label
  from public.memberships m join public.profiles p on p.id=m.user_id
  where m.organisation_id=academy and m.status='active' and not exists(
    select from public.memberships s where s.organisation_id=academy and s.user_id=m.user_id and s.status<>'active')
 )
 select id,user_id,kind,user_id,label,concat_ws('/',id,user_id,kind) from active where kind<>'parent'
 union all
 select g.id,a.user_id,a.kind,c.user_id,a.label||' · '||c.label,
   concat_ws('/',a.id,a.user_id,a.kind,g.id,c.user_id)
 from active a join public.guardianships g on g.parent_id=a.user_id and g.verified and g.organisation_id=academy
 join active c on c.user_id=g.student_id and c.kind='student' where a.kind='parent';
$$;
revoke all on function mentora_mail.boxes(uuid) from public,anon,authenticated;

create or replace function public.mm_inbox(p_org uuid,p_role text,p_link uuid default null,
 p_action text default 'list',p_peer uuid default null,p_body text default null,
 p_nonce uuid default null,p_item uuid default null,p_page integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 academy uuid:=p_org; actor uuid:=auth.uid(); me record; target text; privileged boolean;
 notices jsonb; result jsonb;
begin
 if actor is null then raise insufficient_privilege; end if;
 if p_role='parent' and p_org is null then
   select organisation_id into academy from public.guardianships
    where id=p_link and parent_id=actor and verified;
 elsif p_link is not null or p_role='parent' then raise insufficient_privilege; end if;
 select * into me from mentora_mail.boxes(academy) b where b.person=actor and b.kind=p_role
   and (p_role<>'parent' or b.box=p_link);
 if not found then raise insufficient_privilege; end if;
 privileged:=p_role in ('admin','super_admin');
 if p_page is null or p_page not between 0 and 100000 then raise invalid_parameter_value; end if;

 if p_action='send' then
   select address into target from mentora_mail.boxes(academy)
    where box=p_peer and person<>actor and (privileged or kind in ('admin','super_admin'));
   if not found then raise insufficient_privilege; end if;
   if p_nonce is null or p_body is null or length(p_body)>2000 or p_body !~ '[^[:space:]]'
     then raise invalid_parameter_value; end if;
   perform pg_advisory_xact_lock(hashtextextended(me.address,0));
   if exists(select from mentora_mail.messages where org=academy and sender=me.address and nonce=p_nonce) then
     if not exists(select from mentora_mail.messages where org=academy and sender=me.address and nonce=p_nonce
       and recipient=target and body=p_body) then raise invalid_parameter_value; end if;
   else
     if (select count(*) from mentora_mail.messages where org=academy and sender=me.address
         and sent>clock_timestamp()-interval '1 minute')>=15 then raise sqlstate 'M4003'; end if;
     insert into mentora_mail.messages(org,sender,recipient,body,nonce) values(academy,me.address,target,p_body,p_nonce);
   end if;
 elsif p_action='read' then
   update mentora_mail.messages m set opened=coalesce(opened,clock_timestamp())
     where id=p_item and org=academy and recipient=me.address and exists(
       select from mentora_mail.boxes(academy) where address=m.sender and person<>actor
         and (privileged or kind in ('admin','super_admin')));
   if not found then raise insufficient_privilege; end if;
 elsif p_action is distinct from 'list' then raise invalid_parameter_value; end if;

 select coalesce(jsonb_agg(n),'[]') into notices from (
   select a.id,a.name,a.description,c.name as course,coalesce(a.publish_at,a.created_at) as published
   from public.mm_announcements a left join public.classes c on c.id=a.class_id and c.organisation_id=academy
   where a.organisation_id=academy and a.status='published'
    and (a.publish_at is null or a.publish_at<=now()) and (a.expires_at is null or a.expires_at>now())
    and (a.audience='all' or (privileged and a.audience='admins')
      or (p_role in ('student','parent','teacher') and a.audience=p_role||'s'))
    and (a.class_id is null or (c.id is not null and (privileged or
      (p_role in ('student','parent') and exists(select from public.enrolments e
       where e.organisation_id=academy and e.class_id=c.id and e.student_id=me.learner and e.status='active'))
      or (p_role='teacher' and exists(select from public.class_teachers t
       where t.organisation_id=academy and t.class_id=c.id and t.teacher_id=actor)))))
   order by published desc,a.id limit 80
 ) n;
 with contacts as (
   select box as id,label,kind,address from mentora_mail.boxes(academy)
   where person<>actor and (privileged or kind in ('admin','super_admin'))
 ), mail as (
   select m.id,m.body,m.sent,m.opened is not null as seen,m.sender=me.address as outgoing,c.id as peer
   from mentora_mail.messages m join contacts c
   on (m.recipient=me.address and m.sender=c.address) or (m.sender=me.address and m.recipient=c.address)
   where m.org=academy
 )
 select jsonb_build_object('notices',notices,
   'contacts',coalesce((select jsonb_agg(to_jsonb(c)-'address' order by label,kind,id) from contacts c),'[]'),
   'unread',(select count(*) from mail where not outgoing and not seen),
   'total',(select count(*) from mail),
   'messages',coalesce((select jsonb_agg(page_rows) from
    (select * from mail order by sent desc,id limit 20 offset 20*p_page) page_rows),'[]'))
 into result;
 return result;
end $$;
revoke all on function public.mm_inbox(uuid,text,uuid,text,uuid,text,uuid,uuid,integer) from public,anon;
grant execute on function public.mm_inbox(uuid,text,uuid,text,uuid,text,uuid,uuid,integer) to authenticated;

-- Fail the migration on a failed assertion. Roll back only the test fixtures on success.
do $verify$
declare
 org_id uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); principal uuid:=gen_random_uuid();
 learner uuid:=gen_random_uuid(); guardian uuid:=gen_random_uuid(); tutor uuid:=gen_random_uuid();
 sibling uuid:=gen_random_uuid(); link uuid; second_link uuid; course uuid; foreign_course uuid;
 admin_box uuid; child_box uuid; peer_box uuid; ticket uuid:=gen_random_uuid(); item uuid; r jsonb;
begin
 begin
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    select u,u::text||'@example.invalid',now(),'{}' from unnest(array[principal,learner,guardian,tutor,sibling]) u;
  insert into public.organisations(id,name,slug) values(org_id,'First','test-'||org_id),(other,'Second','test-'||other);
  insert into public.memberships(organisation_id,user_id,role) values
   (org_id,principal,'admin'),(other,principal,'admin'),(org_id,guardian,'parent'),(org_id,tutor,'teacher'),
   (org_id,learner,'student'),(other,learner,'student'),(org_id,sibling,'student');
  select id into admin_box from public.memberships where organisation_id=org_id and user_id=principal;
  select id into child_box from public.memberships where organisation_id=org_id and user_id=learner;
  select id into peer_box from public.memberships where organisation_id=org_id and user_id=sibling;
  insert into public.guardianships(organisation_id,parent_id,student_id,verified)
    values(org_id,guardian,learner,true) returning id into link;
  insert into public.guardianships(organisation_id,parent_id,student_id,verified)
    values(org_id,guardian,sibling,true) returning id into second_link;
  perform set_config('request.jwt.claim.sub',principal::text,true);
  set local role authenticated;
  course:=public.mentora_create_class_simple(org_id,'Physics','Physics');
  foreign_course:=public.mentora_create_class_simple(other,'Private','Private');
  insert into public.enrolments(organisation_id,class_id,student_id,status) values(org_id,course,learner,'active');
  insert into public.class_teachers(organisation_id,class_id,teacher_id) values(org_id,course,tutor);
  insert into public.mm_announcements(organisation_id,class_id,name,status,audience) values
    (org_id,course,'Family','published','parents'),(org_id,course,'Staff','published','teachers'),
    (org_id,course,'Lesson','published','students'),(org_id,null,'Secret','draft','all');
  begin
   insert into public.mm_announcements(organisation_id,class_id,name) values(org_id,foreign_course,'Mismatch');
   raise exception 'Wrong academy accepted';
  exception when invalid_parameter_value then null; end;
  perform public.mm_inbox(org_id,'admin',null,'send',link,'For family',gen_random_uuid());
  perform set_config('request.jwt.claim.sub',guardian::text,true);
  r:=public.mm_inbox(null,'parent',link);
  if r->>'unread' is distinct from '1' or r#>>'{notices,0,name}' is distinct from 'Family'
    or jsonb_array_length(r->'notices')<>1 then raise exception 'Guardian delivery'; end if;
  r:=public.mm_inbox(null,'parent',second_link);
  if r->>'total' is distinct from '0' or r->'notices'<>'[]'::jsonb then raise exception 'Sibling leak'; end if;
  perform set_config('request.jwt.claim.sub',tutor::text,true);
  r:=public.mm_inbox(org_id,'teacher');
  if r#>>'{notices,0,name}' is distinct from 'Staff' or jsonb_array_length(r->'notices')<>1
    then raise exception 'Teacher scope'; end if;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  r:=public.mm_inbox(org_id,'student');
  if r#>>'{notices,0,name}' is distinct from 'Lesson' or jsonb_array_length(r->'notices')<>1
    or jsonb_array_length(r->'contacts')<>1 then raise exception 'Student scope'; end if;
  begin
   perform public.mm_inbox(org_id,'student',null,'send',peer_box,'Peer',ticket);
   raise exception 'Peer access';
  exception when insufficient_privilege then null; end;
  begin
   perform public.mm_inbox(other,'student',null,'send',admin_box,'Foreign',ticket);
   raise exception 'Other academy access';
  exception when insufficient_privilege then null; end;
  perform public.mm_inbox(org_id,'student',null,'send',admin_box,'Help',ticket);
  r:=public.mm_inbox(org_id,'student',null,'send',admin_box,'Help',ticket);
  if r->>'total' is distinct from '1' then raise exception 'Retry duplicated'; end if;
  item:=(r#>>'{messages,0,id}')::uuid;
  begin
   perform public.mm_inbox(org_id,'student',null,'send',admin_box,'Changed',ticket);
   raise exception 'Nonce reuse';
  exception when invalid_parameter_value then null; end;
  begin
   perform public.mm_inbox(org_id,'student',null,'read',p_item=>item);
   raise exception 'Sender marked read';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',principal::text,true);
  r:=public.mm_inbox(org_id,'admin',null,'read',p_item=>item);
  if r->>'unread' is distinct from '0' then raise exception 'Receipt'; end if;
  perform public.mm_inbox(org_id,'admin',null,'send',child_box,'Reply',gen_random_uuid());
  perform set_config('request.jwt.claim.sub',learner::text,true);
  r:=public.mm_inbox(org_id,'student');
  if r->>'unread' is distinct from '1' or r->>'total'<>'2' then raise exception 'Reply'; end if;
  reset role;
  update public.memberships set status='suspended' where id=child_box;
  set local role authenticated;
  begin
   perform public.mm_inbox(org_id,'student');
   raise exception 'Suspension bypass';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',guardian::text,true);
  begin
   perform public.mm_inbox(null,'parent',link);
   raise exception 'Suspended learner guardian bypass';
  exception when insufficient_privilege then null; end;
  reset role;
  if has_schema_privilege('authenticated','mentora_mail','usage')
    or has_function_privilege('anon','public.mm_inbox(uuid,text,uuid,text,uuid,text,uuid,uuid,integer)','execute')
    then raise exception 'Unsafe grants'; end if;
  raise exception 'Rollback fixtures' using errcode='M4099';
 exception when sqlstate 'M4099' then null; end;
 if exists(select from auth.users where id in(principal,learner,guardian,tutor,sibling))
   or exists(select from public.organisations where id in(org_id,other))
   or exists(select from mentora_mail.messages where org=org_id) then raise exception 'Fixture rollback failed'; end if;
 perform set_config('mentora.m4_mail','passed',true);
end $verify$;
notify pgrst,'reload schema';
select true as announcement_scope,true as private_replies,true as read_receipts,
 true as retry_safety,true as suspension_protection,true as fixtures_rolled_back
 where current_setting('mentora.m4_mail',true)='passed';
commit;
