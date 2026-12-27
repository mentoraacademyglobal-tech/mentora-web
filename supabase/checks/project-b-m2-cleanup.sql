-- Read only. Prior Project B M2 browser run, restricted to its two synthetic users.
-- Session counts after cleanup alone cannot attribute revocation to the logout button.
with fixtures as (
  select id, banned_until, last_sign_in_at, email like '%-manager@example.invalid' as manager
  from auth.users
  where raw_app_meta_data->>'mentora_run'='m2-3ef04174e1314248'
    and email in ('m2-3ef04174e1314248-student@example.invalid',
                  'm2-3ef04174e1314248-manager@example.invalid')
), members as (
  select user_id,status from public.memberships where user_id in (select id from fixtures)
)
select
  (select count(*) from fixtures) as accounts,
  (select count(*) from fixtures where banned_until>now()) as banned,
  (select count(*) from members) as memberships,
  (select count(*) from members where status='suspended') as suspended,
  (select count(*) from auth.sessions where user_id in (select id from fixtures)) as sessions_remaining,
  (select count(*) from auth.refresh_tokens r join fixtures f on r.user_id::text=f.id::text
    where not r.revoked) as unrevoked_refresh_tokens,
  exists(select 1 from auth.audit_log_entries l join fixtures f on l.payload->>'actor_id'=f.id::text
    where f.manager and l.payload->>'action'='logout' and l.created_at>=f.last_sign_in_at)
    as manager_logout_event;
