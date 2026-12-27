-- Project B only. Apply after mentora_staging_column_grants.
-- The extra required argument makes new clients fail closed on older schemas.
begin;

create or replace function public.mm_update_staff_role(
  p_user_id uuid, p_role text, p_org uuid, p_preserve_memberships boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  staff constant text[] := array['super_admin','admin','academic_admin','finance_admin',
                                 'content_manager','inventory_manager','teacher'];
  previous text[];
  current_staff text[];
begin
  if p_preserve_memberships is not true or not public.has_role(p_org,'super_admin') then
    raise exception 'Staff assignment denied' using errcode='42501';
  end if;
  if p_role is null or not p_role = any(staff) then
    raise exception 'Invalid staff role' using errcode='22023';
  end if;

  -- Serialize owner changes. Recheck authority after waiting for the academy lock.
  perform 1 from public.organisations where id=p_org for update;
  perform 1 from public.memberships where organisation_id=p_org
    and user_id in (auth.uid(),p_user_id) order by id for update;
  if not public.has_role(p_org,'super_admin') then
    raise exception 'Staff assignment denied' using errcode='42501';
  end if;
  if exists(select 1 from public.memberships where organisation_id=p_org
            and user_id=p_user_id and status is distinct from 'active') then
    raise exception 'Inactive membership' using errcode='M2001';
  end if;

  select array_agg(role::text order by role),
         array_agg(role::text) filter (where role::text = any(staff))
    into previous,current_staff from public.memberships
    where organisation_id=p_org and user_id=p_user_id;
  if previous is null then raise exception 'Member not found' using errcode='P0002'; end if;
  if cardinality(current_staff)>1 then
    raise exception 'Multiple staff roles require review' using errcode='M2002';
  end if;
  if current_staff[1]='super_admin' and p_role<>'super_admin' and not exists(
    select 1 from public.memberships m where m.organisation_id=p_org and m.role='super_admin'
      and m.status='active' and m.user_id<>p_user_id and not exists(
        select 1 from public.memberships other where other.organisation_id=p_org
          and other.user_id=m.user_id and other.status<>'active')
  ) then raise exception 'Last active super administrator' using errcode='M2003'; end if;

  if current_staff is null then
    insert into public.memberships(organisation_id,user_id,role)
      values(p_org,p_user_id,p_role::public.app_role);
  elsif current_staff[1]<>p_role then
    update public.memberships set role=p_role::public.app_role
      where organisation_id=p_org and user_id=p_user_id and status='active'
        and role=current_staff[1]::public.app_role;
  end if;
  if current_staff[1] is distinct from p_role then
    insert into public.mm_audit_logs(organisation_id,actor_id,action,entity,entity_id,details)
      values(p_org,auth.uid(),'role_updated','membership',p_user_id,
        jsonb_build_object('old_roles',previous,'new_role',p_role));
  end if;
  return jsonb_build_object('success',true,'user_id',p_user_id,'new_role',p_role);
end $$;

create or replace function public.mm_invite_staff(
  p_email text,p_role text,p_name text,p_org uuid,p_preserve_memberships boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  address text := lower(btrim(p_email));
  target uuid;
begin
  if p_preserve_memberships is not true or not public.has_role(p_org,'super_admin') then
    raise exception 'Staff assignment denied' using errcode='42501';
  end if;
  if address is null or length(address)>254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or p_role is null or p_role not in ('super_admin','admin','academic_admin','finance_admin',
                                        'content_manager','inventory_manager','teacher') then
    raise exception 'Invalid staff invitation' using errcode='22023';
  end if;
  perform 1 from public.organisations where id=p_org for update;
  if not public.has_role(p_org,'super_admin') then
    raise exception 'Staff assignment denied' using errcode='42501';
  end if;
  select id into target from auth.users where lower(email)=address and email_confirmed_at is not null;
  if target is null then
    insert into public.mm_staff_invitations(organisation_id,email,role,created_by)
      values(p_org,address,p_role::public.app_role,auth.uid())
      on conflict(organisation_id,email) do update set role=excluded.role,created_by=excluded.created_by,
        expires_at=now()+interval '14 days',accepted_at=null;
    insert into public.mm_audit_logs(organisation_id,actor_id,action,entity,details)
      values(p_org,auth.uid(),'staff_invited','staff_invitation',jsonb_build_object('email',address,'role',p_role));
    return jsonb_build_object('action','pending_verified_email','email',address,
      'message','Verify the email and sign in to accept. No email has been sent.');
  end if;

  if exists(select 1 from public.memberships where organisation_id=p_org and user_id=target) then
    perform public.mm_update_staff_role(target,p_role,p_org,true);
  else
    insert into public.memberships(organisation_id,user_id,role) values(p_org,target,p_role::public.app_role);
  end if;
  -- A previous invitation must not grant a second role on the next sign-in.
  update public.mm_staff_invitations set expires_at=now()
    where organisation_id=p_org and email=address and accepted_at is null and expires_at>now();
  insert into public.mm_audit_logs(organisation_id,actor_id,action,entity,entity_id,details)
    values(p_org,auth.uid(),'staff_assigned','membership',target,jsonb_build_object('role',p_role));
  return jsonb_build_object('action','assigned','user_id',target);
end $$;

-- Lock in the same order as an immediate assignment. A pending invitation
-- cannot override a later staff decision or bypass a suspension at sign-in.
create or replace function public.mm_accept_staff_invitations()
returns void language plpgsql security definer set search_path = '' as $$
declare
  address text;
  candidate record;
  invitation public.mm_staff_invitations%rowtype;
begin
  select lower(email) into address from auth.users where id=auth.uid() and email_confirmed_at is not null;
  if address is null then return; end if;
  for candidate in select id,organisation_id from public.mm_staff_invitations
      where email=address and accepted_at is null and expires_at>now() order by organisation_id loop
    perform 1 from public.organisations where id=candidate.organisation_id for update;
    select * into invitation from public.mm_staff_invitations where id=candidate.id and email=address
      and accepted_at is null and expires_at>now() for update;
    if not found then continue; end if;
    perform 1 from public.memberships where organisation_id=invitation.organisation_id
      and user_id in (auth.uid(),invitation.created_by) order by id for update;
    if invitation.role not in ('super_admin','admin','academic_admin','finance_admin',
                               'content_manager','inventory_manager','teacher')
      or not exists(select 1 from public.memberships where organisation_id=invitation.organisation_id
                    and user_id=invitation.created_by and role='super_admin' and status='active')
      or exists(select 1 from public.memberships where organisation_id=invitation.organisation_id
                and user_id in (auth.uid(),invitation.created_by) and status<>'active')
      or exists(select 1 from public.memberships where organisation_id=invitation.organisation_id
                and user_id=auth.uid() and role not in ('parent','student')) then
      continue;
    end if;
    insert into public.memberships(organisation_id,user_id,role)
      values(invitation.organisation_id,auth.uid(),invitation.role);
    update public.mm_staff_invitations set accepted_at=now() where id=invitation.id;
    insert into public.mm_audit_logs(organisation_id,actor_id,action,entity,entity_id)
      values(invitation.organisation_id,auth.uid(),'staff_invitation_accepted','staff_invitation',invitation.id);
  end loop;
end $$;

-- Keep old callers on the same guarded implementation with explicit execution grants.
create or replace function public.mm_update_staff_role(p_user_id uuid,p_role text,p_org uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select public.mm_update_staff_role(p_user_id,p_role,p_org,true)
$$;
create or replace function public.mm_invite_staff(p_email text,p_role text,p_name text,p_org uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select public.mm_invite_staff(p_email,p_role,p_name,p_org,true)
$$;
revoke all on function public.mm_update_staff_role(uuid,text,uuid),
  public.mm_invite_staff(text,text,text,uuid), public.mm_accept_staff_invitations(),
  public.mm_update_staff_role(uuid,text,uuid,boolean),
  public.mm_invite_staff(text,text,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.mm_update_staff_role(uuid,text,uuid),
  public.mm_invite_staff(text,text,text,uuid), public.mm_accept_staff_invitations(),
  public.mm_update_staff_role(uuid,text,uuid,boolean),
  public.mm_invite_staff(text,text,text,uuid,boolean) to authenticated,service_role;
notify pgrst, 'reload schema';
commit;

-- The SQL editor should return five protected signatures, with both flags true.
with guarded(signature) as (values
 ('public.mm_update_staff_role(uuid,text,uuid)'),
 ('public.mm_update_staff_role(uuid,text,uuid,boolean)'),
 ('public.mm_invite_staff(text,text,text,uuid)'),
 ('public.mm_invite_staff(text,text,text,uuid,boolean)'),
 ('public.mm_accept_staff_invitations()')
)
select count(to_regprocedure(signature)) as protected_signatures,
  bool_and(has_function_privilege('authenticated',signature,'EXECUTE')) as authenticated_allowed,
  bool_and(not has_function_privilege('anon',signature,'EXECUTE')) as anonymous_denied
from guarded;
