-- Project B only. Existing account IDs, balances and transaction rows are untouched.
-- Require one wallet per student per academy. Never copy an earlier balance.
begin;
set local lock_timeout='5s';

do $constraints$
begin
  if not exists(select 1 from pg_constraint where conrelid='public.mm_points_accounts'::regclass
                and conname='mm_points_accounts_academy_student_key') then
    alter table public.mm_points_accounts add constraint mm_points_accounts_academy_student_key
      unique(organisation_id,student_id);
  end if;
  if not exists(select 1 from pg_constraint where conrelid='public.mm_coin_accounts'::regclass
                and conname='mm_coin_accounts_academy_student_key') then
    alter table public.mm_coin_accounts add constraint mm_coin_accounts_academy_student_key
      unique(organisation_id,student_id);
  end if;
end $constraints$;
alter table public.mm_points_accounts drop constraint if exists mm_points_accounts_student_id_key;
alter table public.mm_coin_accounts drop constraint if exists mm_coin_accounts_student_id_key;

create or replace function public.mm_student_wallet_bootstrap()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.role='student' then
    insert into public.mm_points_accounts(organisation_id,student_id) values(new.organisation_id,new.user_id)
      on conflict(organisation_id,student_id) do nothing;
    insert into public.mm_coin_accounts(organisation_id,student_id) values(new.organisation_id,new.user_id)
      on conflict(organisation_id,student_id) do nothing;
  end if;
  return new;
end $$;

-- Preserve the existing administrator fallback for missing wallets. Direct
-- balance changes must continue to use the audited mm_adjust_reward routine.
revoke update,delete on public.mm_points_accounts,public.mm_coin_accounts from authenticated,anon,public;
alter policy mm_staff_write on public.mm_points_accounts
  using (public.is_org_admin(organisation_id))
  with check (public.is_org_admin(organisation_id) and balance=0);
alter policy mm_staff_write on public.mm_coin_accounts
  using (public.is_org_admin(organisation_id))
  with check (public.is_org_admin(organisation_id) and balance=0);
alter policy mentora_manager_create on public.mm_points_accounts
  with check (public.is_org_admin(organisation_id) and balance=0);
alter policy mentora_manager_create on public.mm_coin_accounts
  with check (public.is_org_admin(organisation_id) and balance=0);

-- Synthetic checks inside a subtransaction. Any unexpected outcome aborts the migration.
do $verify$
declare
  first_org uuid:=gen_random_uuid();
  second_org uuid:=gen_random_uuid();
  student uuid:=gen_random_uuid();
  actor uuid:=gen_random_uuid();
  wallet uuid;
  kind text;
  account_table text;
begin
  begin
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
      (student,student::text||'@example.invalid',now(),'{}'),(actor,actor::text||'@example.invalid',now(),'{}');
    insert into public.organisations(id,name,slug) values
      (first_org,'First','test-'||first_org),(second_org,'Second','test-'||second_org);
    insert into public.memberships(organisation_id,user_id,role) values
      (first_org,student,'student'),(second_org,student,'student'),(first_org,actor,'finance_admin');
    perform set_config('request.jwt.claim.sub',actor::text,true);
    foreach kind in array array['points','coins'] loop
      account_table:=case kind when 'points' then 'mm_points_accounts' else 'mm_coin_accounts' end;
      set local role authenticated;
      execute format('select id from public.%I where organisation_id=$1 and student_id=$2',account_table)
        into strict wallet using first_org,student;
      if has_table_privilege('authenticated','public.'||account_table,'DELETE')
        or has_any_column_privilege('authenticated','public.'||account_table,'UPDATE')
        then raise exception 'Direct wallet mutations remain enabled'; end if;
      begin
        execute format('insert into public.%I(organisation_id,student_id,balance) values($1,$2,0)',account_table)
          using first_org,actor;
        raise exception 'Unexpected finance insert';
      exception when insufficient_privilege then null; end;
      begin
        perform public.mm_adjust_reward(kind,wallet,1,'Synthetic permission check');
        raise exception 'Unexpected finance adjustment';
      exception when insufficient_privilege then null; end;
      reset role;
      update public.memberships set role='admin' where user_id=actor and organisation_id=first_org;
      set local role authenticated;
      perform public.mm_adjust_reward(kind,wallet,1,'Synthetic permission check');
      reset role;
      update public.memberships set role='finance_admin' where user_id=actor and organisation_id=first_org;
    end loop;
    if (select count(*) from public.mm_points_accounts where student_id=student and
        ((organisation_id=first_org and balance=1) or (organisation_id=second_org and balance=0)))<>2
      or (select count(*) from public.mm_coin_accounts where student_id=student and
        ((organisation_id=first_org and balance=1) or (organisation_id=second_org and balance=0)))<>2
      or (select count(*) from public.mm_reward_transactions where actor_id=actor and student_id=student and organisation_id=first_org)<>2
      then raise exception 'Wallet isolation or transaction check failed'; end if;
    raise exception 'Roll back synthetic wallets' using errcode='M2999';
  exception when sqlstate 'M2999' then null;
  end;
  if exists(select 1 from auth.users where id in (actor,student))
    or exists(select 1 from public.organisations where id in (first_org,second_org))
    then raise exception 'Test cleanup failed'; end if;
end $verify$;
notify pgrst,'reload schema';
commit;

select count(*) as academy_wallet_keys,
  bool_and(not has_table_privilege('authenticated',conrelid,'DELETE')) as direct_delete_denied,
  bool_and(not has_any_column_privilege('authenticated',conrelid,'UPDATE')) as direct_update_denied
from pg_constraint where (conrelid='public.mm_points_accounts'::regclass and conname='mm_points_accounts_academy_student_key')
  or (conrelid='public.mm_coin_accounts'::regclass and conname='mm_coin_accounts_academy_student_key');
