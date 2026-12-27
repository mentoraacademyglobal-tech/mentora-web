import {PGlite} from '@electric-sql/pglite';
import test from 'node:test';
import {verifyStaffSafety} from './staff-safety.mjs';

test('Project B staff assignments preserve family roles and cannot reactivate inactive members',async()=>{
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
      create type app_role as enum ('student','parent','teacher','admin','super_admin',
        'academic_admin','finance_admin','content_manager','inventory_manager');
      create table organisations(id uuid primary key,name text,slug text);
      create table memberships(id uuid primary key default gen_random_uuid(),organisation_id uuid,
        user_id uuid,role app_role,status text not null default 'active',unique(organisation_id,user_id,role));
      create table mm_staff_invitations(id uuid primary key default gen_random_uuid(),organisation_id uuid,
        email text,role app_role,created_by uuid,expires_at timestamptz default now()+interval '14 days',
        accepted_at timestamptz,unique(organisation_id,email));
      create table mm_audit_logs(id uuid primary key default gen_random_uuid(),organisation_id uuid,
        actor_id uuid,action text,entity text,entity_id uuid,details jsonb);
      create function has_role(org uuid,wanted app_role) returns boolean language sql stable as $$
        select exists(select 1 from public.memberships where organisation_id=org and user_id=auth.uid()
          and role=wanted and status='active') and not exists(select 1 from public.memberships
          where organisation_id=org and user_id=auth.uid() and status<>'active')
      $$;
    `);
    await verifyStaffSafety(db);
  } finally { await db.close(); }
});
