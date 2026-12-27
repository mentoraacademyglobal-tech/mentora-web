import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Run the same scenarios on the CI fixture and the private Project B restore.
export async function verifyStaffSafety(db) {
  const migration=await readFile(new URL('../supabase/migrations/20261226000100_staff_membership_safety.sql',import.meta.url),'utf8');
  await db.exec(migration);
  const check=(await db.exec(migration)).at(-1).rows[0];
  assert.deepEqual(check,{protected_signatures:5,authenticated_allowed:true,anonymous_denied:true});
  const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
  const org=crypto.randomUUID(), other=crypto.randomUUID(), owner=crypto.randomUUID();
  const member=crypto.randomUUID(), pending=crypto.randomUUID();
  const email='guardian@example.invalid', pendingEmail='pending@example.invalid';
  await q("insert into organisations(id,name,slug) values ($1,'Safety','safety'),($2,'Other','other')",[org,other]);
  await q(`insert into auth.users(id,email,email_confirmed_at) values
    ($1,'safety-owner@example.invalid',now()),($2,$3,now()),($4,$5,null)`,[owner,member,email,pending,pendingEmail]);
  await q(`insert into memberships(organisation_id,user_id,role,status) values
    ($1,$2,'super_admin','active'),($1,$3,'parent','active'),($1,$3,'student','active'),
    ($4,$3,'teacher','suspended'),($1,$5,'parent','active')`,[org,owner,member,other,pending]);
  async function as(user,sql,args) {
    await q("select set_config('request.jwt.claim.sub',$1,false)",[user]);
    await db.exec('set role authenticated');
    try { return await q(sql,args); } finally { await db.exec('reset role'); }
  }
  const edit=(role,target=member)=>as(owner,'select mm_update_staff_role($1,$2,$3,true)',[target,role,org]);
  const invite=(address,role)=>as(owner,'select mm_invite_staff($1,$2,$3,$4,true) as outcome',[address,role,'Example',org]);
  const rows=(user=member)=>q('select * from memberships where user_id=$1 order by id',[user]);
  const original=await rows();
  assert.equal((await invite(email,'teacher'))[0].outcome.action,'assigned');
  const first=(await rows()).find(r=>r.organisation_id===org && r.role==='teacher');
  assert.ok(first);
  await edit('finance_admin');
  const updated=await rows();
  assert.deepEqual(updated.filter(r=>r.id!==first.id),original);
  assert.deepEqual(updated.find(r=>r.id===first.id),{...first,role:'finance_admin'});
  await assert.rejects(edit('teacher',owner),{code:'M2003'});
  await assert.rejects(edit('student'),{code:'22023'});
  await assert.rejects(as(member,'select mm_update_staff_role($1,$2,$3,true)',[member,'admin',org]),{code:'42501'});
  await assert.rejects(as(owner,'select mm_update_staff_role($1,$2,$3,false)',[member,'admin',org]),{code:'42501'});
  const audits=()=>q('select * from mm_audit_logs where organisation_id=$1 order by id',[org]);
  const before=await audits();
  assert.ok(before.some(r=>r.action==='role_updated' && r.details.new_role==='finance_admin'));
  for(const role of ['finance_admin','parent','student']){
    for(const status of ['suspended','archived']){
      const setStatus=s=>q('update memberships set status=$1 where organisation_id=$2 and user_id=$3 and role=$4',[s,org,member,role]);
      await setStatus(status);
      const snapshot=await rows();
      await assert.rejects(edit('teacher'),{code:'M2001'});
      await assert.rejects(invite(email,'admin'),{code:'M2001'});
      await assert.rejects(as(owner,'select mm_update_staff_role($1,$2,$3)',[member,'teacher',org]),{code:'M2001'});
      await assert.rejects(as(owner,'select mm_invite_staff($1,$2,$3,$4)',[email,'teacher','Example',org]),{code:'M2001'});
      assert.deepEqual(await rows(),snapshot);
      assert.deepEqual(await audits(),before);
      await setStatus('active');
    }
  }
  await q("insert into memberships(organisation_id,user_id,role) values ($1,$2,'teacher')",[org,member]);
  await assert.rejects(edit('admin'),{code:'M2002'});
  assert.equal((await invite(pendingEmail,'admin'))[0].outcome.action,'pending_verified_email');
  await q("update memberships set status='suspended' where user_id=$1",[pending]);
  await q('update auth.users set email_confirmed_at=now() where id=$1',[pending]);
  const suspended=await rows(pending);
  const accept=()=>as(pending,'select mm_accept_staff_invitations()');
  await accept();
  assert.deepEqual(await rows(pending),suspended);
  await q("update memberships set status='active' where user_id=$1",[pending]);
  await invite(pendingEmail,'teacher');
  await accept();
  assert.deepEqual((await rows(pending)).map(r=>r.role).sort(),['parent','teacher']);
  const [rights]=await q(`select has_function_privilege('anon','public.mm_update_staff_role(uuid,text,uuid,boolean)','EXECUTE') as edit,
    has_function_privilege('anon','public.mm_invite_staff(text,text,text,uuid,boolean)','EXECUTE') as invite`);
  assert.deepEqual(rights,{edit:false,invite:false});
}
