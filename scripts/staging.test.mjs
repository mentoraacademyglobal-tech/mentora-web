import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const sql = file => readFile(new URL('../supabase/' + file, import.meta.url), 'utf8');
const migration = await sql('migrations/202612250001_recording_completion.sql');
const db = new PGlite();
const fixture = `CREATE TABLE mm_student_activity (
  student_id text NOT NULL, resource_id text NOT NULL,
  resource_type text NOT NULL, action text NOT NULL
)`;
const insert = (db, student, resource, type = 'recording', action = 'recording_completed') =>
  db.query('INSERT INTO mm_student_activity VALUES ($1,$2,$3,$4)', [student,resource,type,action]);
before(async () => {
  await db.exec(fixture);
  await db.exec(migration);
});
after(() => db.close());

test('migration is repeatable', async () => {
  await db.exec(migration);
  const r = await db.query("SELECT indexname FROM pg_indexes WHERE tablename='mm_student_activity'");
  assert.deepEqual(r.rows, [{indexname:'mm_student_activity_recording_completed_once'}]);
});
test('simultaneous completion requests yield a single row', async () => {
  const results = await Promise.allSettled([insert(db,'s','r'),insert(db,'s','r')]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.status === 'rejected').reason.code, '23505');
});
test('different students can finish the same recording', async () => {
  await insert(db,'a','shared');
  await insert(db,'b','shared');
});
test('a student can complete multiple recordings', async () => {
  await insert(db,'c','one');
  await insert(db,'c','two');
});
test('playback events can continue after completion', async () => {
  await insert(db,'d','lesson');
  for (let i=0;i<2;i++) await insert(db,'d','lesson','recording','play');
});
test('index does not constrain unrelated resources', async () => {
  for (let i=0;i<2;i++) await insert(db,'e','other','lesson');
});
test('pre-existing duplicates stop migration without losing audit rows', async () => {
  await db.exec('BEGIN; DROP INDEX mm_student_activity_recording_completed_once');
  try {
    await insert(db,'f','old');
    await insert(db,'f','old');
    await db.exec('SAVEPOINT rehearsal');
    await assert.rejects(db.exec(migration), {code:'23505'});
    await db.exec('ROLLBACK TO rehearsal');
    assert.equal((await db.query("SELECT * FROM mm_student_activity WHERE student_id='f'")).rows.length,2);
  } finally { await db.exec('ROLLBACK'); }
});
test('synthetic snapshot restores rows and index enforcement in a fresh database', async () => {
  await insert(db,'restore','sample');
  const copy = new PGlite({loadDataDir: await db.dumpDataDir()});
  try {
    const select = 'SELECT * FROM mm_student_activity ORDER BY 1,2,3,4';
    assert.deepEqual((await copy.query(select)).rows,(await db.query(select)).rows);
    await assert.rejects(insert(copy,'restore','sample'), {code:'23505'});
  } finally { await copy.close(); }
});
test('inventory reports present and missing relations and RPC signatures', async () => {
  await db.exec('CREATE ROLE authenticated; CREATE FUNCTION mm_take_upload_slot() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$');
  const inventory = await sql('checks/inventory.sql');
  const [tables,rpcs,summary] = await db.exec(inventory);
  const [row] = summary.rows;
  assert.equal(row.expected_relations, tables.rows.length);
  assert.equal(row.expected_routines, new Set(rpcs.rows.map(r => r.name)).size);
  assert.ok(row.missing_relations.includes('memberships'));
  assert.ok(row.missing_functions.includes('mm_finish_exam'));
  assert.deepEqual(row.no_authenticated_overload, []);
  await db.exec('BEGIN; REVOKE EXECUTE ON FUNCTION mm_take_upload_slot() FROM PUBLIC');
  try {
    assert.deepEqual((await db.exec(inventory))[2].rows[0].no_authenticated_overload, ['mm_take_upload_slot']);
  } finally { await db.exec('ROLLBACK'); }
  assert.equal(tables.rows.find(t => t.name === 'mm_student_activity').present,true);
  assert.equal(tables.rows.find(t => t.name === 'memberships').present,false);
  assert.equal(rpcs.rows.find(t => t.name === 'mm_take_upload_slot').result,'boolean');
  assert.equal(rpcs.rows.find(t => t.name === 'mm_finish_exam').result,null);
  await db.exec(await sql('checks/specialists.sql'));
});
test('inventory covers Manager modules and the roster invitation columns', async () => {
  const inventory = await sql('checks/inventory.sql');
  await db.exec('BEGIN');
  try {
    await db.exec(`CREATE TABLE invite_codes (
      id uuid, code text, role text, class_id uuid, organisation_id uuid,
      created_by uuid, uses_left integer, created_at timestamptz
    )`);
    const [tables,,summary] = await db.exec(inventory);
    const names = new Set(tables.rows.map(row => row.name));
    assert.ok(names.has('invite_codes'));
    assert.ok(!names.has('invites'));
    assert.ok(names.has('mm_notification_templates'));
    assert.deepEqual(summary.rows[0].missing_invite_columns, ['expires_at']);
    await db.exec('ALTER TABLE invite_codes ADD COLUMN expires_at timestamptz');
    assert.deepEqual((await db.exec(inventory))[2].rows[0].missing_invite_columns, []);
  } finally { await db.exec('ROLLBACK'); }
});

test('staging report distinguishes missing migrations and reads private bucket metadata', async () => {
  await db.exec(`
    CREATE SCHEMA supabase_migrations;
    CREATE TABLE supabase_migrations.schema_migrations (name text, version text);
    INSERT INTO supabase_migrations.schema_migrations VALUES ('mentora_staging_baseline','sample');
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (id text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    INSERT INTO storage.buckets VALUES ('mentora-manager-media',false,10485760,ARRAY['application/pdf']);
  `);
  const reports = await db.exec(await sql('checks/staging.sql'));
  assert.equal(reports[0].rows.length,4);
  assert.equal(reports[0].rows.filter(row => row.version === null).length,3);
  assert.equal(reports[1].rows[0].public,false);
  assert.equal(reports.at(-1).rows[0].private_buckets,1);
  const { rows: [summary] } = await db.query(await sql('checks/project-b-summary.sql'));
  assert.equal(summary.media.private, true);
  assert.match(summary.completion_index, /CREATE UNIQUE INDEX/);
  assert.equal(summary.routines.length, 5);
  assert.equal(summary.routines.find(r => r.name === 'mm_take_upload_slot').result, 'boolean');
  assert.equal(summary.routines.find(r => r.name === 'mm_begin_exam').result, null);
});

test('Project B history report requires one version for each of the four migration names', async () => {
  const history = new PGlite();
  try {
    await history.exec(`
      CREATE SCHEMA supabase_migrations;
      CREATE TABLE supabase_migrations.schema_migrations (name text, version text PRIMARY KEY);
      INSERT INTO supabase_migrations.schema_migrations VALUES
        ('mentora_staging_baseline','01'), ('mentora_staging_baseline','02'),
        ('mentora_staging_portal_contract',''), ('mentora_staging_upload_limit','03'),
        ('unrelated','04');
    `);
    const report = await sql('checks/project-b-migrations.sql');
    const statuses = async () => Object.fromEntries((await history.query(report)).rows.map(
      row => [row.name,row.status]
    ));
    assert.deepEqual(await statuses(), {
      mentora_staging_baseline:'duplicate', mentora_staging_portal_contract:'missing version',
      mentora_staging_upload_limit:'version mismatch', mentora_staging_column_grants:'missing',
    });
    await history.exec(`
      UPDATE supabase_migrations.schema_migrations SET name='mentora_staging_column_grants' WHERE version='02';
      UPDATE supabase_migrations.schema_migrations SET version = CASE name
        WHEN 'mentora_staging_baseline' THEN '20261225103108'
        WHEN 'mentora_staging_portal_contract' THEN '20261225103129'
        WHEN 'mentora_staging_upload_limit' THEN '20261225103252'
        WHEN 'mentora_staging_column_grants' THEN '20261225103424'
        ELSE version END;
      BEGIN READ ONLY;
    `);
    assert.deepEqual(Object.values(await statuses()),Array(4).fill('recorded'));
    await history.exec('COMMIT');
  } finally { await history.close(); }
});

test('Project B recovery report distinguishes history from retained SQL without exposing it', async () => {
  const local = new PGlite();
  try {
    const report = await sql('checks/project-b-recovery.sql');
    const run = async () => (await local.query(report)).rows;
    await local.exec(`
      CREATE SCHEMA supabase_migrations;
      CREATE TABLE supabase_migrations.schema_migrations(name text,version text);
      INSERT INTO supabase_migrations.schema_migrations VALUES
        ('mentora_staging_baseline','20261225103108'),
        ('mentora_staging_portal_contract','20261225103129'),
        ('mentora_staging_upload_limit','20261225103252'),
        ('mentora_staging_column_grants','wrong');
    `);
    assert.deepEqual((await run()).map(r => r.status), ['no SQL','no SQL','no SQL','version mismatch']);
    await local.exec(`
      ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN statements text[];
      UPDATE supabase_migrations.schema_migrations SET statements = CASE name
        WHEN 'mentora_staging_baseline' THEN ARRAY['SELECT 123','SELECT 456']
        WHEN 'mentora_staging_portal_contract' THEN ARRAY['SELECT 789',chr(10)]
        ELSE ARRAY[]::text[] END;
      BEGIN READ ONLY;
    `);
    const result = await run();
    assert.deepEqual(result.map(r => r.status), ['SQL present','check entries','no SQL','version mismatch']);
    assert.equal(result[0].statement_count,2);
    assert.equal(result[0].sql_bytes,20);
    assert.match(result[0].statements_sha256,/^[a-f0-9]{64}$/);
    assert(!JSON.stringify(result).includes('SELECT'));
    await local.exec('COMMIT');
  } finally { await local.close(); }
});
