-- Project B. Current payment states, independent of stock movements and delivery.
begin;
create or replace function public.mm_payment_summary(p_org uuid)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
begin
  if auth.uid() is null or p_org is null or not coalesce(
    public.is_org_admin(p_org) or public.has_role(p_org,'finance_admin'),false)
  then raise exception 'Finance access required' using errcode='42501'; end if;

  return (
    with payments as (
      select 'invoices' as source, id, invoice_no as ref, status, amount, created_at
        from public.mm_invoices where organisation_id=p_org
      union all select 'recording-orders',id,order_no,status,amount,created_at
        from public.mm_recording_orders where organisation_id=p_org
      union all select 'tickets',id,ticket_no,status,amount,created_at
        from public.mm_video_tickets where organisation_id=p_org
      union all select 'tute-orders',id,order_no,status,amount,created_at
        from public.mm_tute_orders where organisation_id=p_org
      union all select 'merchandise-orders',id,order_no,status,amount,created_at
        from public.mm_merchandise_orders where organisation_id=p_org
    ), totals as (
      select source, count(*) filter(where status='pending') as pending,
        coalesce(sum(amount) filter(where status='approved'),0) as approved,
        coalesce(sum(amount) filter(where status='refunded'),0) as refunded
      from payments group by source
    ), latest as (
      select * from payments order by created_at desc,source,id limit 5
    )
    select jsonb_build_object(
      'approved',coalesce(sum(approved),0)::text,
      'refunded',coalesce(sum(refunded),0)::text,
      'sources',coalesce(jsonb_object_agg(source,jsonb_build_object(
        'pending',pending,'approved',approved::text,'refunded',refunded::text)),'{}'),
      'recent',coalesce((select jsonb_agg(jsonb_build_object(
        'name',ref,'source',source,'status',status,'amount',amount::text)
        order by created_at desc,source,id) from latest),'[]'))
    from totals
  );
end $$;
revoke all on function public.mm_payment_summary(uuid) from public,anon;
grant execute on function public.mm_payment_summary(uuid) to authenticated;

-- Exercise the RPC as authenticated. Roll back only the synthetic data.
do $$
declare
  org uuid:=gen_random_uuid(); other_org uuid:=gen_random_uuid();
  owner_id uuid:=gen_random_uuid(); finance uuid:=gen_random_uuid();
  learner uuid:=gen_random_uuid(); course uuid; recording uuid; video uuid;
  bill uuid:=gen_random_uuid(); report jsonb;
begin
  if has_function_privilege('anon','public.mm_payment_summary(uuid)','execute')
  then raise exception 'Anonymous access'; end if;
  begin
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
      select u,u::text||'@example.invalid',now(),'{}' from unnest(array[owner_id,finance,learner]) u;
    insert into public.organisations(id,name,slug) values
      (org,'M5 test','m5-'||org),(other_org,'Other','m5-'||other_org);
    insert into public.memberships(organisation_id,user_id,role) values
      (org,owner_id,'admin'),(other_org,owner_id,'admin'),(org,finance,'finance_admin'),
      (org,learner,'student'),(other_org,learner,'student');
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    set local role authenticated;
    course:=public.mentora_create_class_simple(org,'M5 course','M5 subject');
    if public.mm_payment_summary(org) is distinct from
      '{"approved":"0","refunded":"0","sources":{},"recent":[]}'::jsonb
      then raise exception 'Empty report'; end if;
    reset role;
    insert into public.recordings(organisation_id,class_id,title,status,created_by)
      values(org,course,'M5','draft',owner_id) returning id into recording;
    insert into public.mm_videos(organisation_id,name) values(org,'M5') returning id into video;
    insert into public.mm_invoices(id,organisation_id,invoice_no,student_id,amount,status) values
      (bill,org,bill::text,learner,11.11,'pending'),
      (gen_random_uuid(),other_org,other_org::text,learner,999,'approved'),
      (gen_random_uuid(),org,org::text,learner,500,'rejected'),
      (gen_random_uuid(),org,learner::text,learner,400,'cancelled');
    insert into public.mm_recording_orders(organisation_id,order_no,student_id,recording_id,amount,status)
      values(org,recording::text,learner,recording,2.22,'approved');
    insert into public.mm_video_tickets(organisation_id,ticket_no,student_id,video_id,amount,status)
      values(org,video::text,learner,video,3.33,'approved');
    insert into public.mm_tute_orders(organisation_id,order_no,student_id,amount,status)
      values(org,course::text,learner,4.44,'approved');
    insert into public.mm_merchandise_orders(organisation_id,order_no,student_id,amount,status)
      values(org,finance::text,learner,5.55,'approved');
    set local role authenticated;
    report:=public.mm_payment_summary(org);
    if report->>'approved' is distinct from '15.54' or report#>>'{sources,invoices,pending}' is distinct from '1'
      or jsonb_array_length(report->'recent')<>5 or report::text like '%'||other_org::text||'%'
      then raise exception 'Incorrect academy totals'; end if;
    perform set_config('request.jwt.claim.sub',learner::text,true);
    begin
      perform public.mm_payment_summary(org);
      raise exception 'Student allowed';
    exception when insufficient_privilege then null; end;
    perform set_config('request.jwt.claim.sub',finance::text,true);
    begin
      perform public.mm_payment_summary(other_org);
      raise exception 'Other academy allowed';
    exception when insufficient_privilege then null; end;
    perform public.mm_review_purchase('invoices',bill,'approve');
    perform public.mm_review_purchase('invoices',bill,'approve');
    if public.mm_payment_summary(org)->>'approved' is distinct from '26.65'
      then raise exception 'Approval reconciliation'; end if;
    perform public.mm_review_purchase('invoices',bill,'refund','M5 fixture');
    perform public.mm_review_purchase('invoices',bill,'refund','M5 fixture');
    report:=public.mm_payment_summary(org);
    if report->>'approved' is distinct from '15.54' or report->>'refunded' is distinct from '11.11'
      or report#>>'{sources,invoices,pending}' is distinct from '0'
      then raise exception 'Refund reconciliation'; end if;
    reset role;
    update public.memberships set status='suspended' where user_id=finance and organisation_id=org;
    set local role authenticated;
    begin
      perform public.mm_payment_summary(org);
      raise exception 'Suspended finance allowed';
    exception when insufficient_privilege then null; end;
    raise exception using errcode='M5001',message='rollback fixtures';
  exception when sqlstate 'M5001' then null; end;
  if exists(select 1 from auth.users where id in (finance,learner,owner_id))
    or exists(select 1 from public.organisations where id in (org,other_org))
    then raise exception 'Fixtures remain'; end if;
end $$;
select true as reconciled,true as scoped,true as retries,true as fixtures_rolled_back;
commit;
