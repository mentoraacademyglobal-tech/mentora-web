-- Project B M3. Keep the existing enrolment rows, RLS policies and RPC signatures.
begin;
set local lock_timeout='5s';

-- Manual writes may set status, but cannot move a row or change its funding.
-- ended_on stays writable for the existing portals. The trigger owns its value.
revoke insert,update,delete on public.enrolments from public,anon,authenticated;
grant insert (organisation_id,class_id,student_id,status,ended_on),
      update (status,ended_on) on public.enrolments to authenticated;
revoke insert,update,delete on public.mm_invoices from public,anon,authenticated;

create or replace function public.mm_guard_enrolment()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and (new.id,new.organisation_id,new.class_id,new.student_id,new.started_on)
    is distinct from (old.id,old.organisation_id,old.class_id,old.student_id,old.started_on) then
    raise exception 'Enrolment identity cannot change' using errcode='M3001';
  end if;

  -- Hold the eligibility rows through commit, including on a conflicting insert.
  -- Closure and refunds must still work after suspension or class archival.
  if tg_op='INSERT' or (new.status='active' and old.status is distinct from new.status) then
    perform 1 from public.classes where id=new.class_id and organisation_id=new.organisation_id
      and status in ('active','published') for share;
    if not found then
      raise exception 'Class unavailable in this academy' using errcode='M3001';
    end if;
    perform 1 from public.memberships where organisation_id=new.organisation_id
      and user_id=new.student_id order by id for share;
    if not exists (select 1 from public.memberships where organisation_id=new.organisation_id
        and user_id=new.student_id and role='student' and status='active')
      or exists (select 1 from public.memberships where organisation_id=new.organisation_id
        and user_id=new.student_id and status<>'active') then
      raise exception 'Active student membership required' using errcode='M3001';
    end if;
  end if;
  if new.payment_invoice_id is not null and
      (tg_op='INSERT' or new.payment_invoice_id is distinct from old.payment_invoice_id) then
    perform 1 from public.mm_invoices where id=new.payment_invoice_id and status='approved'
      and organisation_id=new.organisation_id and course_id=new.class_id
      and student_id=new.student_id;
    -- Review already holds the per-buyer transaction lock. Locking a second
    -- invoice here would invert lock order with a concurrent refund.
    if not found then
      raise exception 'Invalid enrolment funding' using errcode='M3001';
    end if;
  end if;
  new.ended_on:=case when new.status='left' then
    case when tg_op='UPDATE' and old.status='left' then coalesce(old.ended_on,current_date)
         else current_date end end;
  return new;
end $$;
revoke all on function public.mm_guard_enrolment() from public,anon,authenticated;
create or replace trigger mm_guard_enrolment before insert or update on public.enrolments
  for each row execute function public.mm_guard_enrolment();

-- AFTER avoids a false audit event when ON CONFLICT skips an insert.
create or replace function public.mm_audit_enrolment()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' or (old.status,old.payment_invoice_id) is distinct from
      (new.status,new.payment_invoice_id) then
    insert into public.mm_audit_logs(organisation_id,actor_id,action,entity,entity_id,details)
    values(new.organisation_id,auth.uid(),'enrolment_'||lower(tg_op),'enrolments',new.id,
      jsonb_build_object('previous_status',old.status,'status',new.status,
        'class_id',new.class_id,'student_id',new.student_id,
        'previous_invoice',old.payment_invoice_id,'invoice',new.payment_invoice_id));
  end if;
  return null;
end $$;
revoke all on function public.mm_audit_enrolment() from public,anon,authenticated;
create or replace trigger mm_audit_enrolment after insert or update on public.enrolments
  for each row execute function public.mm_audit_enrolment();

-- Callable only from trusted routines. A second source cannot take ownership
-- of a manual enrolment, replace the funding invoice or restore a paused row.
create or replace function public.mm_enrol_from_source(
  p_org uuid,p_class uuid,p_student uuid,p_invoice uuid
) returns void language plpgsql security invoker set search_path='' as $$
begin
  insert into public.enrolments(organisation_id,class_id,student_id,status,payment_invoice_id)
    values(p_org,p_class,p_student,'active',p_invoice)
    on conflict(class_id,student_id) do nothing;
  if not found then
    perform 1 from public.enrolments where organisation_id=p_org and class_id=p_class
      and student_id=p_student and status='active' for update;
    if not found then
      raise exception 'Review the existing enrolment before granting access' using errcode='M3002';
    end if;
  end if;
end $$;
revoke all on function public.mm_enrol_from_source(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

-- Retain Project B review logic for non-class purchases.
CREATE OR REPLACE FUNCTION public.mm_review_purchase(p_module text, p_record_id uuid, p_decision text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare rec record; v_table text; v_status text; v_other uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='28000'; end if;
 v_table:=case p_module when 'invoices' then 'mm_invoices' when 'recording-orders' then 'mm_recording_orders' when 'tickets' then 'mm_video_tickets' when 'tute-orders' then 'mm_tute_orders' when 'merchandise-orders' then 'mm_merchandise_orders' end;
 v_status:=case p_decision when 'approve' then 'approved' when 'reject' then 'rejected' when 'refund' then 'refunded' when 'cancel' then 'cancelled' end;
 if v_table is null or v_status is null then raise exception 'Invalid review request'; end if;
 execute format('select id,organisation_id,student_id,status,(to_jsonb(t)->>''course_id'')::uuid as course_id,(to_jsonb(t)->>''recording_id'')::uuid as recording_id,(to_jsonb(t)->>''video_id'')::uuid as video_id from public.%I t where id=$1 for update',v_table) into rec using p_record_id;
 if rec.id is null then raise exception 'Order not found'; end if;
 if not (public.is_org_admin(rec.organisation_id) or public.has_role(rec.organisation_id,'finance_admin')) then raise exception 'Finance administration required' using errcode='42501'; end if;
 -- Serialize approvals/refunds for the same buyer so source entitlement changes
 -- from different orders cannot race.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(rec.organisation_id::text||rec.student_id::text,0));
 if rec.status=v_status then return jsonb_build_object('id',rec.id,'status',rec.status,'unchanged',true); end if;
 if (p_decision='refund' and rec.status<>'approved') or (p_decision<>'refund' and rec.status<>'pending') then raise exception 'Order cannot make that status transition'; end if;
 if p_decision<>'approve' and nullif(btrim(p_reason),'') is null then raise exception 'A reason is required'; end if;
 if not exists(select 1 from public.memberships where organisation_id=rec.organisation_id and user_id=rec.student_id and role='student') then raise exception 'Invalid student scope'; end if;
 if p_module='invoices' and rec.course_id is not null and not exists(select 1 from public.classes where id=rec.course_id and organisation_id=rec.organisation_id) then raise exception 'Invalid class scope'; end if;
 if p_module='recording-orders' and not exists(select 1 from public.recordings where id=rec.recording_id and organisation_id=rec.organisation_id) then raise exception 'Invalid recording scope'; end if;
 if p_module='tickets' and not exists(select 1 from public.mm_videos where id=rec.video_id and organisation_id=rec.organisation_id) then raise exception 'Invalid video scope'; end if;
 if p_module='tute-orders' and (not exists(select 1 from public.mm_tute_order_items where order_id=rec.id) or exists(
   select 1 from public.mm_tute_order_items i join public.mm_tutes t on t.id=i.tute_id where i.order_id=rec.id and (i.organisation_id<>rec.organisation_id or t.organisation_id<>rec.organisation_id))) then raise exception 'Invalid or empty tute order'; end if;
 if p_module='merchandise-orders' and (not exists(select 1 from public.mm_merchandise_order_items where order_id=rec.id) or exists(
   select 1 from public.mm_merchandise_order_items i join public.mm_products p on p.id=i.product_id where i.order_id=rec.id and (i.organisation_id<>rec.organisation_id or p.organisation_id<>rec.organisation_id))) then raise exception 'Invalid or empty merchandise order'; end if;
 execute format('update public.%I set status=$1,reviewed_by=$2,reviewed_at=now(),rejection_reason=$3 where id=$4',v_table)
 using v_status,auth.uid(),case when p_decision='approve' then null else left(p_reason,1000) end,rec.id;
 if p_decision='approve' then
   if p_module='invoices' and rec.course_id is not null then
     perform public.mm_enrol_from_source(rec.organisation_id,rec.course_id,rec.student_id,rec.id);
   elsif p_module='recording-orders' then
     insert into public.mm_recording_entitlements(organisation_id,student_id,recording_id,source_order_id)
     values(rec.organisation_id,rec.student_id,rec.recording_id,rec.id)
     on conflict(student_id,recording_id) do update set revoked_at=null,expires_at=null,source_order_id=excluded.source_order_id;
   elsif p_module='tickets' then
     insert into public.mm_video_entitlements(organisation_id,student_id,video_id,source_ticket_id)
     values(rec.organisation_id,rec.student_id,rec.video_id,rec.id)
     on conflict(student_id,video_id) do update set revoked_at=null,expires_at=null,source_ticket_id=excluded.source_ticket_id;
   end if;
 elsif p_decision='refund' then
   if p_module='invoices' and rec.course_id is not null then
     select id into v_other from public.mm_invoices where organisation_id=rec.organisation_id and student_id=rec.student_id and course_id=rec.course_id and status='approved' order by created_at desc,id limit 1;
     -- Transferring funding cannot reactivate a paused or departed learner.
     update public.enrolments set payment_invoice_id=v_other,status=case when v_other is null and status='active' then 'left' else status end
     where organisation_id=rec.organisation_id and student_id=rec.student_id and class_id=rec.course_id and payment_invoice_id=rec.id;
   elsif p_module='recording-orders' then
     select id into v_other from public.mm_recording_orders where organisation_id=rec.organisation_id and student_id=rec.student_id and recording_id=rec.recording_id and status='approved' order by created_at desc limit 1;
     update public.mm_recording_entitlements set source_order_id=coalesce(v_other,source_order_id),revoked_at=case when v_other is null then now() else null end
     where organisation_id=rec.organisation_id and student_id=rec.student_id and recording_id=rec.recording_id and source_order_id=rec.id;
   elsif p_module='tickets' then
     select id into v_other from public.mm_video_tickets where organisation_id=rec.organisation_id and student_id=rec.student_id and video_id=rec.video_id and status='approved' order by created_at desc limit 1;
     update public.mm_video_entitlements set source_ticket_id=coalesce(v_other,source_ticket_id),revoked_at=case when v_other is null then now() else null end
     where organisation_id=rec.organisation_id and student_id=rec.student_id and video_id=rec.video_id and source_ticket_id=rec.id;
   end if;
 end if;
 insert into public.mm_audit_logs(organisation_id,actor_id,action,entity,entity_id,details)
 values(rec.organisation_id,auth.uid(),p_decision,p_module,rec.id,jsonb_build_object('previous_status',rec.status,'status',v_status,'reason',left(p_reason,1000)));
 return jsonb_build_object('id',rec.id,'status',v_status);
end; $function$;

CREATE OR REPLACE FUNCTION public.redeem_invite(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare inv public.invite_codes%rowtype; uid uuid:=auth.uid();
begin
 if uid is null then raise exception 'Sign in required' using errcode='28000'; end if;
 begin
   select * into strict inv from public.invite_codes where upper(code)=upper(btrim(p_code)) for update;
 exception when no_data_found or too_many_rows then
   raise exception 'This invite is invalid, expired or revoked';
 end;
 if (inv.expires_at is not null and inv.expires_at<=now()) then raise exception 'This invite is invalid, expired or revoked'; end if;
 if inv.role not in ('student','parent','teacher') then raise exception 'This code cannot grant staff administration'; end if;
 if exists(select 1 from public.memberships where organisation_id=inv.organisation_id and user_id=uid and status<>'active') then raise exception 'Account access is restricted' using errcode='42501'; end if;
 if inv.class_id is not null and not exists(select 1 from public.classes where id=inv.class_id and organisation_id=inv.organisation_id) then raise exception 'Invalid class scope'; end if;
 if inv.role='parent' and not exists(select 1 from public.memberships where organisation_id=inv.organisation_id and user_id=inv.for_student and role='student') then raise exception 'Invalid student scope'; end if;
 if exists(select 1 from public.mm_invite_redemptions where invite_id=inv.id and user_id=uid) then
   return jsonb_build_object('role',inv.role,'class_id',inv.class_id,'already_redeemed',true);
 end if;
 if inv.uses_left<1 then raise exception 'This invite is invalid, expired or revoked'; end if;
 insert into public.memberships(organisation_id,user_id,role) values(inv.organisation_id,uid,inv.role) on conflict do nothing;
 if inv.class_id is not null and inv.role='student' then
   perform public.mm_enrol_from_source(inv.organisation_id,inv.class_id,uid,null);
 elsif inv.class_id is not null and inv.role='teacher' then
   insert into public.class_teachers(organisation_id,class_id,teacher_id) values(inv.organisation_id,inv.class_id,uid) on conflict do nothing;
 elsif inv.role='parent' then
   insert into public.guardianships(organisation_id,parent_id,student_id,verified) values(inv.organisation_id,uid,inv.for_student,true) on conflict do nothing;
 end if;
 insert into public.mm_invite_redemptions(invite_id,user_id) values(inv.id,uid);
 update public.invite_codes set uses_left=uses_left-1 where id=inv.id;
 return jsonb_build_object('role',inv.role,'class_id',inv.class_id);
end; $function$;

revoke all on function public.mm_review_purchase(text,uuid,text,text),public.redeem_invite(text) from public,anon;
grant execute on function public.mm_review_purchase(text,uuid,text,text),public.redeem_invite(text) to authenticated;

-- Exercise real authorization and transaction rollback before committing.
do $verify$
declare
  org uuid:=gen_random_uuid(); other_org uuid:=gen_random_uuid();
  admin_id uuid:=gen_random_uuid(); finance uuid:=gen_random_uuid();
  learner uuid:=gen_random_uuid(); newcomer uuid:=gen_random_uuid();
  course uuid; first_bill uuid:=gen_random_uuid(); second_bill uuid:=gen_random_uuid();
  invite text:=gen_random_uuid()::text; second_code text:=gen_random_uuid()::text;
  state text; response jsonb; manual_id uuid;
begin
  if has_function_privilege('authenticated','public.mm_enrol_from_source(uuid,uuid,uuid,uuid)','execute')
    or has_table_privilege('authenticated','public.enrolments','delete')
    or has_column_privilege('authenticated','public.enrolments','payment_invoice_id','insert')
    or has_column_privilege('authenticated','public.enrolments','class_id','update')
    or has_any_column_privilege('authenticated','public.mm_invoices','update')
    or has_function_privilege('anon','public.redeem_invite(text)','execute')
    or has_function_privilege('anon','public.mm_review_purchase(text,uuid,text,text)','execute')
    then raise exception 'Unexpected enrolment privileges'; end if;
  begin
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
      select u,u::text||'@example.invalid',now(),'{}' from unnest(array[admin_id,finance,learner,newcomer]) u;
    insert into public.organisations(id,name,slug) values (org,'M3 test','m3-'||org),(other_org,'Other','m3-'||other_org);
    insert into public.memberships(organisation_id,user_id,role) values
      (org,admin_id,'admin'),(org,finance,'finance_admin'),(org,learner,'student'),
      (other_org,admin_id,'admin'),(other_org,learner,'student');
    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    set local role authenticated;
    course:=public.mentora_create_class_simple(org,'Test course','Test subject');
    begin
      insert into public.enrolments(organisation_id,student_id,class_id) values(other_org,learner,course);
      raise exception 'Cross-academy class accepted';
    exception when sqlstate 'M3001' then null; end;
    begin
      insert into public.enrolments(organisation_id,student_id,class_id) values(org,finance,course);
      raise exception 'Non-student accepted';
    exception when sqlstate 'M3001' then null; end;
    reset role;
    insert into public.mm_invoices(id,organisation_id,invoice_no,student_id,course_id,amount)
      select i,org,i::text,learner,course,100 from unnest(array[first_bill,second_bill]) i;
    insert into public.invite_codes(organisation_id,code,role,class_id,uses_left)
      values(org,invite,'student',course,1),(org,second_code,'student',course,1);
    update public.classes set status='archived' where id=course;
    set local role authenticated;
    perform set_config('request.jwt.claim.sub',newcomer::text,true);
    begin
      perform public.redeem_invite(invite);
      raise exception 'Closed class invitation succeeded';
    exception when sqlstate 'M3001' then null; end;
    perform set_config('request.jwt.claim.sub',finance::text,true);
    begin
      perform public.mm_review_purchase('invoices',first_bill,'approve');
      raise exception 'Closed class payment succeeded';
    exception when sqlstate 'M3001' then null; end;
    reset role;
    if exists(select 1 from public.memberships where user_id=newcomer and organisation_id=org)
      or exists(select 1 from public.mm_invite_redemptions where user_id=newcomer)
      or exists(select 1 from public.invite_codes where code=invite and uses_left<>1)
      then raise exception 'Failed redemption left changes'; end if;
    update public.classes set status='published' where id=course;
    update public.memberships set status='suspended' where user_id=learner and organisation_id=org;
    set local role authenticated;
    begin
      perform public.mm_review_purchase('invoices',first_bill,'approve');
      raise exception 'Suspended payment accepted';
    exception when sqlstate 'M3001' then null; end;
    perform set_config('request.jwt.claim.sub',learner::text,true);
    begin
      perform public.redeem_invite(invite);
      raise exception 'Suspended invite accepted';
    exception when insufficient_privilege then null; end;
    reset role;
    update public.memberships set status='active' where user_id=learner and organisation_id=org;
    set local role authenticated;
    begin
      perform public.mm_review_purchase('invoices',first_bill,'approve');
      raise exception 'Student approval accepted';
    exception when insufficient_privilege then null; end;
    perform set_config('request.jwt.claim.sub',finance::text,true);
    perform public.mm_review_purchase('invoices',first_bill,'approve');
    response:=public.mm_review_purchase('invoices',first_bill,'approve');
    if response->>'unchanged' is distinct from 'true' then raise exception 'Approval retry failed'; end if;
    reset role;
    if not exists(select 1 from public.enrolments where payment_invoice_id=first_bill and status='active')
      or (select count(*) from public.mm_audit_logs where entity_id=first_bill and action='approve')<>1
      then raise exception 'Funding or approval audit failed'; end if;

    foreach state in array array['paused','left'] loop
      perform set_config('request.jwt.claim.sub',admin_id::text,true);
      set local role authenticated;
      update public.enrolments set status=state where student_id=learner and class_id=course;
      if not found then raise exception 'Manual edit unavailable'; end if;
      perform set_config('request.jwt.claim.sub',finance::text,true);
      begin
        perform public.mm_review_purchase('invoices',second_bill,'approve');
        raise exception 'Approval reactivated learner';
      exception when sqlstate 'M3002' then null; end;
      perform set_config('request.jwt.claim.sub',learner::text,true);
      begin
        perform public.redeem_invite(second_code);
        raise exception 'Invitation consumed for inactive enrolment';
      exception when sqlstate 'M3002' then null; end;
      reset role;
      if not exists(select 1 from public.mm_invoices where id=second_bill and status='pending' and reviewed_at is null)
        or exists(select 1 from public.mm_audit_logs where entity_id=second_bill)
        or not exists(select 1 from public.invite_codes where code=second_code and uses_left=1)
        or not exists(select 1 from public.enrolments where student_id=learner and class_id=course
          and payment_invoice_id=first_bill and status=state and (ended_on is not null)=(state='left'))
        then raise exception 'Conflict did not roll back'; end if;
    end loop;

    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    set local role authenticated;
    update public.enrolments set status='active' where student_id=learner and class_id=course;
    perform set_config('request.jwt.claim.sub',finance::text,true);
    perform public.mm_review_purchase('invoices',second_bill,'approve');
    reset role;
    if not exists(select 1 from public.enrolments where payment_invoice_id=first_bill and status='active')
      then raise exception 'Second approval replaced prior funding'; end if;
    set local role authenticated;
    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    update public.enrolments set status='paused' where student_id=learner and class_id=course;
    perform set_config('request.jwt.claim.sub',finance::text,true);
    perform public.mm_review_purchase('invoices',first_bill,'refund','Synthetic refund');
    reset role;
    if not exists(select 1 from public.enrolments where payment_invoice_id=second_bill and status='paused')
      then raise exception 'Refund reactivated or lost funding'; end if;
    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    set local role authenticated;
    update public.enrolments set status='active' where student_id=learner and class_id=course;
    perform set_config('request.jwt.claim.sub',finance::text,true);
    perform public.mm_review_purchase('invoices',second_bill,'refund','Final refund');
    perform set_config('request.jwt.claim.sub',newcomer::text,true);
    perform public.redeem_invite(upper(invite));
    response:=public.redeem_invite(invite);
    if response->>'already_redeemed' is distinct from 'true' or not public.is_enrolled(course)
      then raise exception 'Invitation retry or access failed'; end if;
    reset role;
    if (select count(*) from public.mm_invite_redemptions where user_id=newcomer)<>1
      or not exists(select 1 from public.invite_codes where code=invite and uses_left=0)
      or not exists(select 1 from public.enrolments where student_id=learner and class_id=course
        and status='left' and ended_on=current_date and payment_invoice_id is null)
      or (select count(*) from public.mm_audit_logs where organisation_id=org and action='enrolment_insert')<>2
      then raise exception 'Redemption, audit or final refund failed'; end if;
    -- An exhausted code cannot be used by a different identity.
    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    set local role authenticated;
    begin
      perform public.redeem_invite(invite);
      raise exception 'Exhausted code accepted' using errcode='M3998';
    exception when raise_exception then
      if sqlerrm<>'This invite is invalid, expired or revoked' then raise; end if;
    end;
    update public.enrolments set status='paused' where student_id=newcomer and class_id=course;
    reset role;
    update public.memberships set status='archived' where organisation_id=org and user_id=newcomer;
    set local role authenticated;
    begin
      update public.enrolments set status='active' where student_id=newcomer and class_id=course;
      raise exception 'Archived member reactivated';
    exception when sqlstate 'M3001' then null; end;
    update public.enrolments set status='left' where student_id=newcomer and class_id=course;
    if not found then raise exception 'Inactive learner could not be closed'; end if;
    reset role;
    -- An approval must not convert an existing manual grant into paid access.
    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    set local role authenticated;
    course:=public.mentora_create_class_simple(org,'Manual class','Test subject');
    insert into public.enrolments(organisation_id,class_id,student_id,status,ended_on)
      values(org,course,learner,'active',null) returning id into manual_id;
    reset role;
    second_bill:=gen_random_uuid();
    insert into public.mm_invoices(id,organisation_id,invoice_no,student_id,course_id,amount)
      values(second_bill,org,second_bill::text,learner,course,100);
    perform set_config('request.jwt.claim.sub',finance::text,true);
    set local role authenticated;
    perform public.mm_review_purchase('invoices',second_bill,'approve');
    perform public.mm_review_purchase('invoices',second_bill,'refund','Manual access stays active');
    reset role;
    if not exists(select 1 from public.enrolments where id=manual_id and status='active' and payment_invoice_id is null)
      then raise exception 'Manual access changed'; end if;
    raise exception 'Rollback M3 fixtures' using errcode='M3999';
  exception when sqlstate 'M3999' then null;
  end;
  if exists(select 1 from public.organisations where id in (org,other_org))
    or exists(select 1 from auth.users where id in (learner,newcomer,admin_id,finance))
    or exists(select 1 from public.mm_audit_logs where organisation_id=org)
    then raise exception 'M3 fixture cleanup failed'; end if;
  perform set_config('mentora.m3_enrolment_check','passed',true);
end $verify$;
notify pgrst,'reload schema';
select true as enrolment_safeguards,true as payment_approval_and_refund,
       true as invitation_redemption,true as fixtures_rolled_back
where current_setting('mentora.m3_enrolment_check',true)='passed';
commit;
