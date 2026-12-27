-- Project B SQL Editor only. Run as a single batch. No emails, no persistent fixtures.
-- Exercise RLS on the Student academy list and the database's specialist permission helper.
do $verify$
declare
  learner uuid := gen_random_uuid();
  actor uuid := gen_random_uuid();
  first_org uuid := gen_random_uuid();
  second_org uuid := gen_random_uuid();
  spec record;
  n integer := 0;
begin
  begin
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
      (learner,learner::text||'@example.invalid',now(),'{}'),
      (actor,actor::text||'@example.invalid',now(),'{}');
    insert into public.organisations(id,name,slug) values
      (first_org,'First','check-'||first_org),(second_org,'Second','check-'||second_org);
    insert into public.memberships(organisation_id,user_id,role) values
      (first_org,learner,'student'),(second_org,learner,'student'),
      (second_org,learner,'parent'),(first_org,actor,'teacher');
    perform set_config('request.jwt.claim.sub',learner::text,true);
    set local role authenticated;
    select count(*) into n from public.memberships m join public.organisations o on m.organisation_id=o.id
      where m.user_id=auth.uid() and m.role='student' and m.status='active';
    if n<>2 then raise exception 'Expected two student academies'; end if;
    reset role;
    update public.memberships set status='suspended'
      where organisation_id=second_org and user_id=learner and role='parent';
    set local role authenticated;
    select count(*) into n from public.memberships m join public.organisations o on m.organisation_id=o.id
      where m.user_id=auth.uid() and m.role='student' and m.status='active';
    if n<>1 or not public.has_role(first_org,'student') or public.has_role(second_org,'student')
      then raise exception 'Academy suspension isolation failed'; end if;
    reset role;
    perform set_config('request.jwt.claim.sub',actor::text,true);
    for spec in select * from (values
      ('academic_admin','exams','invoices',true),
      ('finance_admin','invoices','exams',true),
      ('content_manager','resources','products',false),
      ('inventory_manager','products','resources',false),
      ('teacher','attendance','invoices',true)
    ) as roles(role_name,allowed,denied,directory) loop
      update public.memberships set role=spec.role_name::public.app_role,status='active'
        where organisation_id=first_org and user_id=actor;
      set local role authenticated;
      if public.mm_has_permission(first_org,spec.allowed,'write') is not true
        or public.mm_has_permission(first_org,spec.denied,'read') is not false
        or public.mm_has_permission(first_org,'students','read') is distinct from spec.directory
        or public.mm_has_permission(first_org,'students','write') is not false
        or public.mm_has_permission(second_org,spec.allowed,'read') is not false
        then raise exception 'Unexpected permissions for %',spec.role_name; end if;
      reset role;
      update public.memberships set status='suspended' where organisation_id=first_org and user_id=actor;
      set local role authenticated;
      if public.mm_has_permission(first_org,spec.allowed,'read') is not false
        then raise exception 'Suspension failed for %',spec.role_name; end if;
      reset role;
    end loop;
    raise exception 'Roll back test identities' using errcode='M2999';
  exception when sqlstate 'M2999' then null;
  end;
  if exists(select 1 from auth.users where id in (learner,actor))
    or exists(select 1 from public.organisations where id in (first_org,second_org))
    then raise exception 'Synthetic data rollback failed'; end if;
  perform set_config('mentora.academy_checked','passed',true);
end $verify$;
select true as academy_isolation,5 as specialist_roles,true as suspension_blocked,true as fixtures_rolled_back
where current_setting('mentora.academy_checked',true)='passed';
