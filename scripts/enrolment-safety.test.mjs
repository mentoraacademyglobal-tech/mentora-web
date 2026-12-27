import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

// Minimal platform fixtures for CI. The private replay separately runs this
// same migration against the complete recovered Project B schema and policies.
test('M3 enrolment, invoice and invitation safeguards survive reapplication',async()=>{
  const db=new PGlite();
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      grant usage on schema auth to authenticated;
      create table organisations(id uuid primary key,name text,slug text);
      create table memberships(id uuid primary key default gen_random_uuid(),organisation_id uuid,
        user_id uuid,role text,status text default 'active',unique(organisation_id,user_id,role));
      create table classes(id uuid primary key default gen_random_uuid(),organisation_id uuid,status text default 'active');
      create table enrolments(id uuid primary key default gen_random_uuid(),organisation_id uuid,class_id uuid,
        student_id uuid,status text default 'active',started_on date default current_date,ended_on date,
        payment_invoice_id uuid,unique(class_id,student_id));
      create table recordings(id uuid,organisation_id uuid);
      create table mm_videos(id uuid,organisation_id uuid);
      create table mm_tutes(id uuid,organisation_id uuid);
      create table mm_tute_order_items(order_id uuid,tute_id uuid,organisation_id uuid);
      create table mm_products(id uuid,organisation_id uuid);
      create table mm_merchandise_order_items(order_id uuid,product_id uuid,organisation_id uuid);
      create table mm_invoices(id uuid primary key,organisation_id uuid,student_id uuid,course_id uuid,
        created_at timestamptz default now(),amount numeric,invoice_no text,status text default 'pending',reviewed_by uuid,reviewed_at timestamptz,rejection_reason text);
      create table invite_codes(id uuid primary key default gen_random_uuid(),organisation_id uuid,code text unique,
        role text,class_id uuid,uses_left integer,expires_at timestamptz,for_student uuid);
      create table mm_invite_redemptions(invite_id uuid,user_id uuid,primary key(invite_id,user_id));
      create table mm_audit_logs(organisation_id uuid,actor_id uuid,action text,entity text,entity_id uuid,details jsonb);
      create function has_role(uuid,text) returns boolean language sql stable security definer as $$
        select exists(select 1 from public.memberships where organisation_id=$1 and user_id=auth.uid() and role=$2 and status='active')
      $$;
      create function is_org_admin(uuid) returns boolean language sql stable as $$select public.has_role($1,'admin')$$;
      create function is_enrolled(uuid) returns boolean language sql stable as $$
        select exists(select 1 from enrolments where class_id=$1 and student_id=auth.uid() and status='active')
      $$;
      create function mentora_create_class_simple(uuid,text,text) returns uuid language sql security definer as $$
        insert into classes(organisation_id) values($1) returning id
      $$;
      grant select,insert,update,delete on enrolments to authenticated;
      alter table enrolments enable row level security;
      create policy admins on enrolments for all to authenticated using(is_org_admin(organisation_id));
      create policy self on enrolments for select to authenticated using(student_id=auth.uid());
    `);
    const sql=await readFile(new URL('../supabase/migrations/20261227000100_enrolment_safeguards.sql',import.meta.url),'utf8');
    for(let i=0;i<2;i++){
      const result=await db.exec(sql);
      assert.deepEqual(result.at(-2).rows,[{enrolment_safeguards:true,payment_approval_and_refund:true,
        invitation_redemption:true,fixtures_rolled_back:true}]);
      for(const table of ['auth.users','organisations','classes','memberships','enrolments',
        'mm_invoices','invite_codes','mm_invite_redemptions','mm_audit_logs']){
        assert.deepEqual((await db.query('select * from '+table)).rows,[]);
      }
    }
  } finally {await db.close();}
});
