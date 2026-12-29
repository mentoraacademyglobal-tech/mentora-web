-- Browse published metadata without exposing playback or a writable owner view.
begin;
revoke all on public.mm_video_catalog from public,anon,authenticated;
grant select on public.mm_video_catalog to authenticated;

do $$
declare
  org uuid:=gen_random_uuid(); outside uuid:=gen_random_uuid();
  learner uuid:=gen_random_uuid(); finance uuid:=gen_random_uuid();
  video uuid:=gen_random_uuid(); request_id uuid:=gen_random_uuid();
  ticket uuid; result jsonb;
begin
  if has_table_privilege('anon','public.mm_video_catalog','select')
     or has_any_column_privilege('authenticated','public.mm_video_catalog','insert,update')
     or has_table_privilege('authenticated','public.mm_video_catalog','delete')
     or exists(select 1 from pg_attribute where attrelid='public.mm_video_catalog'::regclass and attname='video_asset_ref')
  then raise exception 'Unexpected catalog privileges or columns'; end if;
  begin
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
      select u,u::text||'@example.invalid',now(),'{}' from unnest(array[finance,learner]) u;
    insert into public.organisations(id,name,slug) values
      (org,'M5 video','m5-'||org),(outside,'Other','m5-'||outside);
    insert into public.memberships(organisation_id,user_id,role) values
      (org,finance,'finance_admin'),(org,learner,'student');
    insert into public.mm_videos(id,organisation_id,name,price,status,video_asset_ref) values
      (video,org,'M5 video',9.99,'published','synthetic'),
      (gen_random_uuid(),org,'Draft',10,'draft',null),
      (gen_random_uuid(),outside,'Other',11,'published',null);
    perform set_config('request.jwt.claim.sub',learner::text,true);
    set local role authenticated;
    if (select count(*) from public.mm_video_catalog where organisation_id in (org,outside))<>1
      or not exists(select 1 from public.mm_video_catalog where id=video and price=9.99)
      or exists(select 1 from public.mm_videos where id=video)
    then raise exception 'Catalog isolation failed'; end if;
    result:=public.mm_create_purchase('video',video,1,'cash',null,null,null,request_id);
    ticket:=(result->>'id')::uuid;
    if (result->>'amount')::numeric is distinct from 9.99
      or result is distinct from public.mm_create_purchase('video',video,1,'cash',null,null,null,request_id)
      or exists(select 1 from public.mm_videos where id=video)
    then raise exception 'Checkout or pending access failed'; end if;
    perform set_config('request.jwt.claim.sub',finance::text,true);
    perform public.mm_review_purchase('tickets',ticket,'approve');
    perform set_config('request.jwt.claim.sub',learner::text,true);
    if not exists(select 1 from public.mm_videos where id=video and video_asset_ref='synthetic')
    then raise exception 'Approved access missing'; end if;
    perform set_config('request.jwt.claim.sub',finance::text,true);
    perform public.mm_review_purchase('tickets',ticket,'refund','M5 fixture');
    perform set_config('request.jwt.claim.sub',learner::text,true);
    if exists(select 1 from public.mm_videos where id=video)
      or not exists(select 1 from public.mm_video_catalog where id=video)
    then raise exception 'Incorrect access after refund'; end if;
    raise exception using errcode='M5002',message='rollback fixtures';
  exception when sqlstate 'M5002' then null; end;
  if exists(select 1 from auth.users where id in (finance,learner))
     or exists(select 1 from public.organisations where id in (org,outside))
  then raise exception 'Fixtures remain'; end if;
end $$;
select true as catalog_read_only,true as checkout_retry,true as entitlement,true as fixtures_rolled_back;
commit;
