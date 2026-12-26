// Offline only. Reconstruct the API column model in temporary PostgreSQL.
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const dir = process.argv[2];
const read = name => readFile(join(dir, name));
const model = JSON.parse(await read('model.json'));
const rows = JSON.parse(await read('rows.json'));
const rpc = JSON.parse(await read('rpc-names.json'));
const sql = name => readFile(new URL('../supabase/' + name, import.meta.url), 'utf8');
const lists = (await sql('checks/inventory.sql')).split('\n').filter(l => l.startsWith('WITH expected'));
assert.equal(lists.length, 2);
for (const [i, names] of [Object.keys(model), rpc].entries()) {
  const expected = Array.from(lists[i].matchAll(/'(\w+)'/g), m => m[1]);
  assert.equal(expected.length, [57,25][i]);
  for (const name of expected) assert(names.includes(name), name);
}
const quote = name => {
  assert.match(name, /^[a-z_][a-z_0-9]*$/);
  return '"' + name + '"';
};
const types = new Map(['text','numeric','boolean','uuid','date','jsonb','timestamp with time zone']
  .map(t => [t,t]).concat([['int32','integer'],['int64','bigint'],['public.app_role','text']]));
const db = new PGlite();
let links = 0;
try {
  const statements = [];
  const keys = [];
  for (const [table, columns] of Object.entries(model)) {
    const fields = [], pk = [];
    for (const [column, [format, required, primary, fk]] of Object.entries(columns)) {
      assert(types.has(format));
      fields.push(quote(column)+' '+types.get(format)+(required?' NOT NULL':''));
      if (primary) pk.push(quote(column));
      // Only enforce links internal to the exported subset.
      if (fk && rows[table] && rows[fk[0]]) {
        keys.push('ALTER TABLE '+quote(table)+' ADD FOREIGN KEY ('+quote(column)+') REFERENCES '+
          quote(fk[0])+'('+quote(fk[1])+') DEFERRABLE INITIALLY DEFERRED');
      }
    }
    if (pk.length) fields.push('PRIMARY KEY ('+pk.join(',')+')');
    statements.push('CREATE TABLE '+quote(table)+' ('+fields.join(',')+')');
  }
  links = keys.length;
  assert(links > 0);
  await db.exec([...statements,...keys,await sql('migrations/202612250001_recording_completion.sql')].join(';\n'));
  await db.transaction(async tx => {
    for (const [table,data] of Object.entries(rows)) {
      await tx.query('INSERT INTO '+quote(table)+' SELECT * FROM jsonb_populate_recordset(null::'+
        quote(table)+',$1)', [JSON.stringify(data)]);
    }
  });
  // Replay owner-reported history metadata only, never hosted migration bodies.
  await db.exec('CREATE SCHEMA supabase_migrations; CREATE TABLE supabase_migrations.schema_migrations (name text UNIQUE, version text PRIMARY KEY)');
  const history = JSON.parse(await read('owner-history.json'));
  assert.equal(history.length, 4);
  for (const {name,version} of history) {
    await db.query('INSERT INTO supabase_migrations.schema_migrations VALUES ($1,$2)',[name,version]);
  }
  const start = performance.now();
  const restored = new PGlite({loadDataDir: await db.dumpDataDir()});
  try {
    const query = async text => (await restored.query(text)).rows;
    assert.equal((await query("SELECT count(*) AS n FROM pg_tables WHERE schemaname='public'"))[0].n,71);
    const report = await query(await sql('checks/project-b-migrations.sql'));
    assert.equal(report.length,4);
    assert(report.every(row => row.status === 'recorded'));
    for (const table of Object.keys(model)) {
      const select = 'SELECT to_jsonb(t) AS data FROM '+quote(table)+' t ORDER BY 1';
      const result = await query(select);
      assert.equal(result.length, rows[table]?.length ?? 0);
      assert.deepEqual(result,(await db.query(select)).rows);
    }
    const scores = await query('SELECT score,submitted_at IS NOT NULL AS submitted FROM mm_exam_attempts ORDER BY score');
    assert.deepEqual(scores.map(s=>s.submitted ? Number(s.score) : null),[2,2,null]);
    const events = await query("SELECT last_position_seconds FROM recording_progress p JOIN mm_student_activity a ON p.user_id=a.student_id AND p.recording_id::text=a.resource_id WHERE p.completed AND a.action='recording_completed'");
    assert.deepEqual(events,[{last_position_seconds:19}]);
    await assert.rejects(restored.exec('INSERT INTO mm_student_activity SELECT gen_random_uuid(), student_id, action, resource_type, resource_id, metadata, created_at, organisation_id FROM mm_student_activity'),
      e=>e.code==='23505' && e.constraint==='mm_student_activity_recording_completed_once');
    assert.deepEqual(await query('SELECT file_path FROM mm_resources'),[{file_path:'material.png'}]);
    const bytes = await read('material.png');
    assert.equal(createHash('sha256').update(bytes).digest('hex'),'431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460');
    console.log('Offline recovery passed', {foreignKeys:links, rows:Object.values(rows).flat().length,
      fileBytes:bytes.length, dumpReloadCheckMs:Math.round(performance.now()-start)});
  } finally { await restored.close(); }
} finally { await db.close(); }
