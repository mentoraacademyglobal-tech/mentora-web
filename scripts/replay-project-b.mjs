import {verifyStaffSafety} from './staff-safety.mjs';
// Offline only. Verify every migration before executing any SQL in fresh in-memory PostgreSQL.
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { manifest, verify } from './verify-migrations.mjs';

const [csv, sample] = process.argv.slice(2);
const files = await verify(await readFile(csv,'utf8'));
const check = name => readFile(new URL('../supabase/checks/'+name+'.sql',import.meta.url),'utf8');
const fixture = name => readFile(join(sample,name));
const rows = JSON.parse(await fixture('rows.json'));
const {organisation_id: org, student_id: student} = rows.enrolments[0];
let db = new PGlite();
let stage = 'platform fixtures';
const query = async (sql, params) => (await db.query(sql,params)).rows;
try {
  await db.exec(await readFile(new URL('./project-b-platform.sql',import.meta.url),'utf8'));
  for (const [i,{sql,filename}] of files.entries()) {
    stage = filename;
    await db.transaction(async tx => {
      await tx.exec(sql);
      await tx.query('INSERT INTO supabase_migrations.schema_migrations VALUES ($1,$2,ARRAY[$3::text])',
        [...manifest[i].slice(0,2),sql]);
    });
    console.log('Replayed',filename);
  }
  stage = 'sample identities';
  await query("INSERT INTO auth.users(id,email) VALUES ($1,'sample@example.invalid')",[student]);
  await query("INSERT INTO organisations(id,name,slug) VALUES ($1,'Example','example')",[org]);
  await query("INSERT INTO memberships(organisation_id,user_id,role) VALUES ($1,$2,'student')",[org,student]);
  const order = ['boards','qualifications','subjects','syllabus_versions','classes','enrolments',
    'recordings','mm_resources','mm_announcements','mm_exams','mm_exam_questions','mm_exam_attempts',
    'mm_student_activity','recording_progress'];
  for (const table of order) {
    stage = table;
    await query('INSERT INTO '+table+' SELECT * FROM jsonb_populate_recordset(NULL::'+table+',$1)',
      [JSON.stringify(rows[table])]);
  }
  // Restore the recorded audit row before progress. The completion trigger
  // then encounters the original event and leaves its identity intact.
  stage = 'sample equality';
  const snapshot = async () => {
    const result = {};
    for (const table of order) {
      result[table] = await query('SELECT to_jsonb(t) AS row FROM '+table+' t ORDER BY 1');
    }
    return result;
  };
  const imported = await snapshot();
  for (const table of order) {
    const expected = await query('SELECT to_jsonb(t) AS row FROM jsonb_populate_recordset(NULL::'+
      table+',$1) t ORDER BY 1',[JSON.stringify(rows[table])]);
    assert.deepEqual(imported[table],expected);
  }
  assert.equal(Object.values(imported).flat().length,20);
  assert.equal(rows.mm_resources[0].file_path,'material.png');
  assert.equal(createHash('sha256').update(await fixture('material.png')).digest('hex'),
    '431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460');

  // The public sample excludes private exam snapshots. Create a fresh local
  // paper to verify that the private schema and an open attempt survive reload.
  stage = 'fresh exam';
  const exam = {...rows.mm_exams[0],id:crypto.randomUUID(),starts_at:null,duration_minutes:30};
  const item = {...rows.mm_exam_questions.find(q=>q.exam_id===rows.mm_exams[0].id),
    id:crypto.randomUUID(),exam_id:exam.id};
  await query('INSERT INTO mm_exams SELECT * FROM jsonb_populate_record(NULL::mm_exams,$1)',[JSON.stringify(exam)]);
  await query('INSERT INTO mm_exam_questions SELECT * FROM jsonb_populate_record(NULL::mm_exam_questions,$1)',[JSON.stringify(item)]);
  const signIn = async (actor = student) => {
    await query("SELECT set_config('request.jwt.claim.sub',$1,false)",[actor]);
    await db.exec('SET ROLE authenticated');
  };
  const begin = async () => (await query('SELECT mm_begin_exam($1) AS paper',[exam.id]))[0].paper;
  const slot = async () => (await query('SELECT mm_take_upload_slot() AS ok'))[0].ok;
  await signIn();
  const paper = await begin();
  assert.equal(paper.questions.length,1);
  assert(!('key' in paper.questions[0]));
  assert.equal(await slot(),true);
  await db.exec('RESET ROLE');
  // The sanitized sample uses a short relative path. Add a second local
  // resource with the organization prefix expected by the storage policies.
  const objectPath = org+'/materials/material.png';
  const resource = {...rows.mm_resources[0],id:crypto.randomUUID(),file_path:objectPath};
  await query('INSERT INTO mm_resources SELECT * FROM jsonb_populate_record(NULL::mm_resources,$1)',[JSON.stringify(resource)]);
  await query("INSERT INTO storage.objects(bucket_id,name) VALUES ('mentora-manager-media',$1)",[objectPath]);
  const visible = async () => (await query('SELECT name FROM storage.objects WHERE name=$1',[objectPath])).length;
  const before = await snapshot();
  stage = 'dump and reload';
  const dump = await db.dumpDataDir();
  await db.close();
  db = new PGlite({loadDataDir:dump});
  assert.deepEqual(await snapshot(),before);
  stage = 'catalogue';
  const [summary] = await query(await check('project-b-summary'));
  assert.deepEqual([summary.public_tables,summary.public_policies,summary.storage_policies],[70,313,7]);
  assert.deepEqual(summary.media,{private:true,bytes:10485760,
    types:['application/pdf','image/jpeg','image/png','image/webp','application/zip']});
  assert.match(summary.completion_index,/UNIQUE INDEX.*student_id, resource_id.*recording_completed.*'recording'/);
  assert.equal(summary.routines.length,6);
  for (const r of summary.routines) {
    assert.equal(r.authenticated_execute,r.arguments!=='p_recording uuid, p_seconds integer');
  }
  // The original 25th routine remains installed but is no longer called by Manager.
  assert.equal((await query("select has_function_privilege('authenticated','public.mm_revenue_total()','execute') as present"))[0].present,true);
  const inventory = (await db.exec(await check('inventory'))).at(-1).rows[0];
  assert.deepEqual(inventory,{expected_relations:58,expected_routines:33,missing_relations:[],
    missing_invite_columns:[],missing_functions:['mm_attendance_report','mm_coursework','mm_discussion','mm_edit_lesson','mm_guardian_progress','mm_inbox','mm_payment_summary','mm_session_attendance','mm_student_heartbeat','mm_updates'],no_authenticated_overload:[]});
  const restored = await query(await check('project-b-recovery'));
  assert.deepEqual(restored.map(r=>[r.version,r.name,r.sql_bytes,r.statements_sha256]),manifest);
  const model = JSON.parse(await fixture('model.json'));
  const columns = await query("SELECT table_name,column_name,data_type,udt_name FROM information_schema.columns WHERE table_schema='public'");
  const expectedNames = Object.entries(model).flatMap(([table,attrs])=>Object.keys(attrs).map(k=>table+'.'+k));
  assert.equal(expectedNames.length,582);
  assert.deepEqual(columns.map(c=>c.table_name+'.'+c.column_name).sort(),expectedNames.sort());
  const apiType = {integer:'int32',bigint:'int64','USER-DEFINED':'public.app_role'};
  for (const c of columns) {
    if (c.data_type==='USER-DEFINED') assert.equal(c.udt_name,'app_role');
    assert.equal(apiType[c.data_type] ?? c.data_type,model[c.table_name][c.column_name][0]);
  }
  console.log('Reload verified: 20 sample rows, PNG, history, 582 columns, policy counts, bucket and inventory');

  stage = 'role checks';
  await signIn();
  const access = async () => (await query('SELECT mm_portal_access() AS state'))[0].state;
  assert.deepEqual(await access(),{active:true,blocked:false,authenticated:true});
  stage = 'active Storage access';
  assert.equal(await visible(),1);
  stage = 'column grants';
  const [rights] = await query(`SELECT
    has_column_privilege('profiles','full_name','UPDATE') AS full_name,
    has_column_privilege('profiles','phone','UPDATE') AS phone,
    has_column_privilege('profiles','email','UPDATE') AS email,
    has_column_privilege('mm_notifications','is_read','UPDATE') AS mark_read,
    has_schema_privilege('mentora_exam_private','USAGE') AS private_access`);
  assert.deepEqual(rights,{full_name:true,phone:true,email:false,mark_read:true,private_access:false});
  stage = 'resume and submit';
  assert.deepEqual(await begin(),paper);
  const finish = async answers => (await query('SELECT mm_finish_exam($1,$2) AS grade',
    [paper.attempt_id,JSON.stringify(answers)]))[0].grade;
  const grade = await finish({[item.id]:item.correct_answer.value});
  assert.deepEqual(grade,{submitted:true,score:2,total:2});
  assert.deepEqual(await finish({}),grade);
  stage = 'upload window';
  for (let i=1;i<12;i++) assert.equal(await slot(),true);
  assert.equal(await slot(),false);
  stage = 'progress';
  await query('SELECT save_recording_progress($1,23,true)',[rows.recordings[0].id]);
  await db.exec('RESET ROLE');
  const after = await snapshot();
  assert.deepEqual(after.mm_student_activity,imported.mm_student_activity);
  assert.equal(after.recording_progress[0].row.last_position_seconds,23);
  assert.equal(after.recording_progress[0].row.completed_at,imported.recording_progress[0].row.completed_at);
  stage = 'suspension';
  await query("UPDATE memberships SET status='suspended' WHERE user_id=$1",[student]);
  await signIn();
  assert.deepEqual(await access(),{active:false,blocked:true,authenticated:true});
  stage = 'suspended Storage access';
  assert.equal(await visible(),0);
  console.log('Storage visibility, authenticated grants, private paper resume, grade/retry, quota, recording and suspension passed');

  stage = 'M2 staff membership safety';
  await db.exec('RESET ROLE');
  await verifyStaffSafety(db);
  stage = 'Project B rollback-only staff verification';
  const safetyResult = (await db.exec(await check('project-b-staff-safety'))).at(-1).rows[0];
  assert.deepEqual(safetyResult,{staff_assignment:true,parent_and_guardian:true,suspension_blocked:true,archive_blocked:true,fixtures_rolled_back:true});
  console.log('M2 role changes, parent preservation, inactive membership blocks and pending invitations passed');
  stage = 'academy wallet isolation';
  const wallets=()=>Promise.all(['mm_points_accounts','mm_coin_accounts','mm_reward_transactions']
    .map(table=>query('select * from public.'+table+' order by id')));
  const priorWallets=await wallets();
  assert.ok(priorWallets[0].length && priorWallets[1].length);
  const walletSql=await readFile(new URL('../supabase/migrations/20261226000200_academy_wallets.sql',import.meta.url),'utf8');
  for(let i=0;i<2;i++){
    const [wallet]=(await db.exec(walletSql)).at(-1).rows;
    assert.deepEqual(await wallets(),priorWallets);
    assert.deepEqual(wallet,{academy_wallet_keys:2,direct_delete_denied:true,direct_update_denied:true});
  }
  console.log('Isolated wallets, finance read-only access, audited admin adjustments and repeat application passed');
  stage = 'academy presence';
  const presenceSql=await readFile(new URL('../supabase/migrations/20261226000300_academy_presence.sql',import.meta.url),'utf8');
  const presence=()=>query('select * from public.mm_student_presence order by id');
  const beforePresence=await presence();
  for(let i=0;i<2;i++){
    const [result]=(await db.exec(presenceSql)).at(-1).rows;
    assert.deepEqual(result,{academy_index:true,authenticated_allowed:true,anonymous_denied:true});
    assert.deepEqual(await presence(),beforePresence);
  }
  assert.deepEqual((await db.exec(await check('inventory'))).at(-1).rows[0],{...inventory,missing_functions:['mm_attendance_report','mm_coursework','mm_discussion','mm_edit_lesson','mm_guardian_progress','mm_inbox','mm_payment_summary','mm_session_attendance','mm_updates']});
  console.log('Presence isolation, authorization, rollback and repeat application passed');
  stage = 'academy visibility and specialist permissions';
  const academyCheck=await check('project-b-academies');
  const result=(await db.exec(academyCheck)).at(-1).rows;
  assert.deepEqual(result,[{academy_isolation:true,specialist_roles:5,suspension_blocked:true,fixtures_rolled_back:true}]);
  for(const sql of [academyCheck,await check('project-b-staff-safety')]){
    assert.deepEqual((await db.exec(sql.slice(sql.lastIndexOf('\nselect true')))).at(-1).rows,[]);
  }
  console.log('Project B academy isolation, five specialist roles, suspension and rollback passed');
  stage = 'staff invitation authority';
  await db.exec('RESET ROLE');
  const owner = crypto.randomUUID();
  const admin = crypto.randomUUID();
  const invited = crypto.randomUUID();
  const email = 'teacher@example.invalid';
  await query(`INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
    ($1,'owner@example.invalid',now()),($2,'admin@example.invalid',now())`,[owner,admin]);
  await query(`INSERT INTO memberships(organisation_id,user_id,role) VALUES
    ($1,$2,'super_admin'),($1,$3,'admin')`,[org,owner,admin]);
  const invite = target => query('SELECT mm_invite_staff($1,$2,$3,$4) AS result',
    [email,'teacher','Example',target]);
  await signIn(admin);
  await assert.rejects(invite(org),{code:'42501'});
  await db.exec('RESET ROLE');
  await signIn(owner);
  await assert.rejects(invite(crypto.randomUUID()),{code:'42501'});
  assert.equal((await invite(org))[0].result.action,'pending_verified_email');

  stage = 'staff invitation verification and retry';
  await db.exec('RESET ROLE');
  await query('INSERT INTO auth.users(id,email) VALUES ($1,$2)',[invited,email]);
  const accept = async () => {
    await signIn(invited);
    await query('SELECT mm_accept_staff_invitations()');
    await db.exec('RESET ROLE');
    return query('SELECT role,status FROM memberships WHERE user_id=$1 AND organisation_id=$2',[invited,org]);
  };
  assert.deepEqual(await accept(),[]);
  await query('UPDATE auth.users SET email_confirmed_at=now() WHERE id=$1',[invited]);
  for (let retry=0;retry<2;retry++) {
    assert.deepEqual(await accept(),[{role:'teacher',status:'active'}]);
  }
  assert.equal((await query(`SELECT id FROM mm_audit_logs WHERE actor_id=$1 AND organisation_id=$2
    AND action='staff_invitation_accepted'`,[invited,org])).length,1);
  stage = 'verified guardian access after staff change';
  await query("insert into memberships(organisation_id,user_id,role) values ($1,$2,'parent')",[org,invited]);
  await query('insert into guardianships(organisation_id,parent_id,student_id,verified) values ($1,$2,$3,true)',[org,invited,student]);
  const guardianAccess=async()=>{
    await signIn(invited);
    const [result]=await query("select has_role($1,'parent') as parent,is_guardian_of($2) as linked",[org,student]);
    await db.exec('RESET ROLE');
    assert.deepEqual(result,{parent:true,linked:true});
  };
  await guardianAccess();
  await signIn(owner);
  await query("select mm_update_staff_role($1,'academic_admin',$2,true)",[invited,org]);
  await db.exec('RESET ROLE');
  await guardianAccess();
  console.log('Verified guardian link and active parent role retained after staff role change');
  console.log('Staff invitation authority, verified acceptance and single audit entry on retry passed');
  stage = 'M3 enrolment safeguards';
  const guardSql=await readFile(new URL('../supabase/migrations/20261227000100_enrolment_safeguards.sql',import.meta.url),'utf8');
  const enrolmentData=()=>Promise.all(['enrolments','memberships','mm_invoices','invite_codes','mm_invite_redemptions','mm_audit_logs']
    .map(table=>query('select * from public.'+table+' order by 1,2')));
  const beforeGuard=await enrolmentData();
  for(let i=0;i<2;i++){
    const checks=(await db.exec(guardSql)).at(-2).rows;
    assert.deepEqual(checks,[{enrolment_safeguards:true,payment_approval_and_refund:true,invitation_redemption:true,fixtures_rolled_back:true}]);
    assert.deepEqual(await enrolmentData(),beforeGuard);
  }
  console.log('M3 payment, refund, invitation, rollback and repeat migration passed');
  stage = 'M3 class integrity';
  const classSql=await readFile(new URL('../supabase/migrations/20261227000200_class_integrity.sql',import.meta.url),'utf8');
  const classData=()=>Promise.all(['subjects','syllabus_versions','classes','class_teachers']
    .map(table=>query('select * from public.'+table+' order by 1,2,3')));
  const priorClasses=await classData();
  for(let i=0;i<2;i++){
    const result=(await db.exec(classSql)).at(-2).rows;
    assert.deepEqual(result,[{subject_and_syllabus:true,batch_mapping:true,teacher_scope:true,fixtures_rolled_back:true}]);
    assert.deepEqual(await classData(),priorClasses);
  }
  console.log('M3 class integrity, batch mapping, teacher access and rollback passed');
  stage = 'M3 enrolment lifecycle';
  const course=rows.enrolments[0].class_id;
  await db.exec('BEGIN');
  try {
    const access=async expected=>{
      await signIn(student);
      const [row]=await query('select public.is_enrolled($1) as allowed',[course]);
      await db.exec('RESET ROLE');
      assert.equal(row.allowed,expected);
    };
    const change=async(actor,status,expected)=>{
      await signIn(actor);
      const result=await query(`update public.enrolments set status=$1,
        ended_on=case when $1='left' then current_date else null end
        where organisation_id=$2 and class_id=$3 and student_id=$4
        returning status,ended_on is not null as ended`,[status,org,course,student]);
      await db.exec('RESET ROLE');
      assert.deepEqual(result,expected ? [{status,ended:status==='left'}] : []);
    };
    // The earlier storage test suspended the restored learner.
    await access(false);
    await query("update public.memberships set status='active' where organisation_id=$1 and user_id=$2 and role='student'",[org,student]);
    await access(true);
    await change(student,'left',false);
    await change(invited,'paused',false);
    await change(admin,'paused',true);
    await access(false);
    await change(admin,'active',true);
    await access(true);
    await change(admin,'left',true);
    await access(false);
    await change(admin,'active',true);
    await access(true);
  } finally { await db.exec('ROLLBACK'); }
  console.log('M3 enrolment access, role restrictions, pause, departure and reactivation passed');
  stage = 'M3 timetable and attendance';
  const scheduleSql=await readFile(new URL('../supabase/migrations/20261227000300_timetable_attendance.sql',import.meta.url),'utf8');
  const timetable=()=>query('select * from public.sessions order by id');
  const priorLessons=await timetable();
  for(let i=0;i<2;i++){
    const result=(await db.exec(scheduleSql)).at(-2).rows;
    assert.deepEqual(result,[{timetable_conflicts:true,attendance_scope:true,attendance_corrections:true,fixtures_rolled_back:true}]);
    assert.deepEqual(await timetable(),priorLessons);
    assert.deepEqual(await query('select * from public.mm_attendance'),[]);
  }
  assert.deepEqual((await db.exec(await check('inventory'))).at(-1).rows[0],{...inventory,missing_functions:['mm_attendance_report','mm_coursework','mm_discussion','mm_guardian_progress','mm_inbox','mm_payment_summary','mm_updates']});
  console.log('M3 timetable, attendance, corrections and rollback passed twice');
  stage = 'M3 attendance reporting';
  const reportSql=await readFile(new URL('../supabase/migrations/20261227000400_attendance_report.sql',import.meta.url),'utf8');
  for(let i=0;i<2;i++){
    const result=(await db.exec(reportSql)).at(-2).rows;
    assert.deepEqual(result,[{report_totals:true,report_scope:true,corrected_history:true,fixtures_rolled_back:true}]);
    assert.deepEqual(await timetable(),priorLessons);
    assert.deepEqual(await query('select * from public.mm_attendance'),[]);
  }
  assert.deepEqual((await db.exec(await check('inventory'))).at(-1).rows[0],{...inventory,missing_functions:['mm_coursework','mm_discussion','mm_guardian_progress','mm_inbox','mm_payment_summary','mm_updates']});
  console.log('M3 report totals, permissions, history and rollback passed twice');
  stage = 'M4 coursework access';
  await db.exec('BEGIN');
  const otherAcademy=crypto.randomUUID();
  try {
    await query("insert into organisations(id,name,slug) values($1,'Other','m4-'||$1::uuid::text)",[otherAcademy]);
    await query("insert into mm_assessments(organisation_id,name,status) values($1,'M4 other','published')",[otherAcademy]);
    await signIn(admin);
    await query(`insert into mm_assessments(organisation_id,course_id,name,status) values
      ($1,$2,'M4 class','published'),($1,null,'M4 general','published'),($1,$2,'M4 draft','draft')`,[org,course]);
    await db.exec('RESET ROLE');
    const visible=async expected=>{
      await signIn(student);
      const records=await query("select name from mm_assessments where name like 'M4 %' order by name");
      assert.deepEqual(records.map(row=>row.name),expected);
      await db.exec('RESET ROLE');
    };
    await visible([]);
    await query("update memberships set status='active' where organisation_id=$1 and user_id=$2 and role='student'",[org,student]);
    await visible(['M4 class','M4 general']);
    await signIn(admin);
    await query("update enrolments set status='paused' where organisation_id=$1 and class_id=$2 and student_id=$3",[org,course,student]);
    await db.exec('RESET ROLE');
    await visible(['M4 general']);
    await signIn(admin);
    await query("update mm_assessments set status='archived' where organisation_id=$1 and name='M4 general'",[org]);
    await db.exec('RESET ROLE');
    await visible([]);
  } finally { await db.exec('ROLLBACK'); }
  assert.deepEqual(await query('select id from organisations where id=$1',[otherAcademy]),[]);
  console.log('M4 coursework publication, enrolment, isolation, archive and rollback passed');
  stage='M4 coursework submissions';
  const workSql=await readFile(new URL('../supabase/migrations/20261228000100_coursework.sql',import.meta.url),'utf8');
  for(let i=0;i<2;i++){
    const result=(await db.exec(workSql)).at(-2).rows;
    assert.deepEqual(result,[{submissions:true,resubmissions:true,marking_and_feedback:true,access_controls:true,fixtures_rolled_back:true}]);
    assert.deepEqual(await query('select * from mm_coursework_versions'),[]);
  }
  assert.deepEqual((await db.exec(await check('inventory'))).at(-1).rows[0],{...inventory,missing_functions:['mm_discussion','mm_guardian_progress','mm_inbox','mm_payment_summary','mm_updates']});
  console.log('M4 submissions, revisions, marking, feedback, permissions and rollback passed twice');
  stage='M4 recording delivery';
  const delivery=await readFile(new URL('../supabase/migrations/20261228000200_recording_delivery.sql',import.meta.url),'utf8');
  for(let i=0;i<2;i++){
    assert.deepEqual((await db.exec(delivery)).at(-2).rows,[{recording_delivery:true,sticky_progress:true,entitlement_scope:true,activity_audit:true,fixtures_rolled_back:true}]);
  }
  console.log('M4 recording delivery, progress, passes, audit and rollback passed twice');
  stage='M4 guardian progress';
  const family=await readFile(new URL('../supabase/migrations/20261228000300_guardian_progress.sql',import.meta.url),'utf8');
  for(let i=0;i<2;i++){
    assert.deepEqual((await db.exec(family)).at(-2).rows,[{verified_links:true,academy_isolation:true,progress_and_results:true,suspension_protection:true,fixtures_rolled_back:true}]);
  }
  assert.deepEqual((await db.exec(await check('inventory'))).at(-1).rows[0],{...inventory,missing_functions:['mm_discussion','mm_inbox','mm_payment_summary','mm_updates']});
  console.log('M4 guardian reports, scope, suspension and rollback passed twice');
  stage='M4 communications';
  const communications=await readFile(new URL('../supabase/migrations/20261228000400_communications.sql',import.meta.url),'utf8');
  for(let i=0;i<2;i++){
    assert.deepEqual((await db.exec(communications)).at(-2).rows,[{announcement_scope:true,private_replies:true,
      read_receipts:true,retry_safety:true,suspension_protection:true,fixtures_rolled_back:true}]);
  }
  assert.deepEqual((await db.exec(await check('inventory'))).at(-1).rows[0],{...inventory,missing_functions:['mm_discussion','mm_payment_summary','mm_updates']});
  console.log('M4 notices, messages and rollback passed twice');
  stage='M4 discussion moderation and updates';
  const moderation=await readFile(new URL('../supabase/migrations/20261229000100_discussion_updates.sql',import.meta.url),'utf8');
  for(let i=0;i<2;i++){
    assert.deepEqual((await db.exec(moderation)).at(-2).rows,[{moderation:true,class_scope:true,notifications:true,audit:true,fixtures_rolled_back:true}]);
  }
  assert.deepEqual((await db.exec(await check('inventory'))).at(-1).rows[0],{...inventory,missing_functions:['mm_payment_summary']});
  console.log('M4 discussion moderation and updates passed twice');
  stage='M4 read-only access audit';
  assert.deepEqual((await db.exec(await check('project-b-m4-access'))).at(-1).rows,[{
    routine_permissions:true,row_security:true,private_data:true,protected_writes:true,private_media:true
  }]);
  console.log('M4 access audit passed');

  stage='M5 payment summary';
  const payments=await readFile(new URL('../supabase/migrations/20261230000100_payment_summary.sql',import.meta.url),'utf8');
  for(let i=0;i<2;i++){
    assert.deepEqual((await db.exec(payments)).at(-2).rows,[{
      reconciled:true,scoped:true,retries:true,fixtures_rolled_back:true
    }]);
  }
  assert.deepEqual((await db.exec(await check('inventory'))).at(-1).rows[0],{...inventory,missing_functions:[]});
  console.log('M5 reconciliation, permissions, retries and rollback passed twice');

  stage='M5 video catalog';
  const catalog=await readFile(new URL('../supabase/migrations/20261230000200_video_catalog_access.sql',import.meta.url),'utf8');
  for(let i=0;i<2;i++){
    assert.deepEqual((await db.exec(catalog)).at(-2).rows,[{
      catalog_read_only:true,checkout_retry:true,entitlement:true,fixtures_rolled_back:true
    }]);
  }
  console.log('M5 read-only catalog, checkout, approval and refund passed twice');


} catch (e) {
  console.error('Failed at',stage,e.code,e.position,e.code==='ERR_ASSERTION' ? e.stack.split('\n').at(-1) : e.message.slice(0,110));
  process.exitCode = 1;
} finally { await db.close(); }
