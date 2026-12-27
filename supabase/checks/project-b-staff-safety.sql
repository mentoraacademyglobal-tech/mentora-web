-- Project B SQL Editor only. Run the entire file. No email or persistent fixture.
-- The inner exception rolls back all fixture writes even if the outer block commits.
do $verify$
declare
  academy uuid := gen_random_uuid();
  owner_id uuid := gen_random_uuid();
  guardian uuid := gen_random_uuid();
  learner uuid := gen_random_uuid();
  address text := guardian::text || '@example.invalid';
  parent_row uuid := gen_random_uuid();
  staff_row uuid;
  inactive text;
begin
  begin
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
      (owner_id,owner_id::text||'@example.invalid',now(),'{}'),
      (guardian,address,now(),'{}'),(learner,learner::text||'@example.invalid',now(),'{}');
    insert into public.organisations(id,name,slug) values(academy,'Synthetic staff check','check-'||academy);
    insert into public.memberships(id,organisation_id,user_id,role) values
      (gen_random_uuid(),academy,owner_id,'super_admin'),(parent_row,academy,guardian,'parent'),
      (gen_random_uuid(),academy,learner,'student');
    insert into public.guardianships(organisation_id,parent_id,student_id,verified)
      values(academy,guardian,learner,true);

    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    set local role authenticated;
    perform public.mm_invite_staff(address,'teacher','Synthetic',academy,true);
    select id into strict staff_row from public.memberships where organisation_id=academy
      and user_id=guardian and role='teacher';
    perform public.mm_update_staff_role(guardian,'academic_admin',academy,true);
    perform set_config('request.jwt.claim.sub',guardian::text,true);
    if not public.has_role(academy,'parent') or not public.is_guardian_of(learner)
      or not exists(select 1 from public.memberships where id=parent_row and role='parent' and status='active')
      or not exists(select 1 from public.memberships where id=staff_row and role='academic_admin' and status='active')
      then raise exception 'Parent or staff check failed'; end if;
    reset role;
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    foreach inactive in array array['suspended','archived'] loop
      update public.memberships set status=inactive where id=staff_row;
      set local role authenticated;
      begin
        perform public.mm_update_staff_role(guardian,'admin',academy,true);
        raise exception 'Role change should have been blocked';
      exception when sqlstate 'M2001' then null; end;
      begin
        perform public.mm_invite_staff(address,'teacher','Synthetic',academy,true);
        raise exception 'Verified assignment should have been blocked';
      exception when sqlstate 'M2001' then null; end;
      reset role;
      if not exists(select 1 from public.memberships where id=staff_row and status=inactive and role='academic_admin')
        then raise exception 'Inactive row changed'; end if;
    end loop;
    raise exception 'Rollback synthetic checks' using errcode='M2999';
  exception when sqlstate 'M2999' then null;
  end;
  if exists(select 1 from auth.users where id in (owner_id,guardian,learner))
    or exists(select 1 from public.organisations where id=academy)
    then raise exception 'Fixture rollback failed'; end if;
  perform set_config('mentora.staff_safety_checked','passed',true);
end $verify$;
select true as staff_assignment, true as parent_and_guardian, true as suspension_blocked,
       true as archive_blocked, true as fixtures_rolled_back
where current_setting('mentora.staff_safety_checked',true)='passed';
