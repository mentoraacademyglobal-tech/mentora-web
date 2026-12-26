import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { manifest, verify } from './verify-migrations.mjs';

test('Project B private CSV round trip at reported sizes and corruption checks', async () => {
  const db = new PGlite();
  try {
    const sql = file => readFile(new URL('../supabase/checks/project-b-'+file+'.sql',import.meta.url),'utf8');
    await db.exec('CREATE SCHEMA supabase_migrations; CREATE TABLE supabase_migrations.schema_migrations(version text, name text, statements text[])');
    const originals = [];
    for (const [version,name,size] of manifest) {
      const prefix = '-- "Δ"\r\nSELECT 1;\n-- ';
      const text = prefix+'x'.repeat(size-Buffer.byteLength(prefix));
      originals.push(text);
      await db.query('INSERT INTO supabase_migrations.schema_migrations VALUES ($1,$2,ARRAY[$3::text])',[version,name,text]);
    }
    await db.exec('BEGIN READ ONLY');
    const report = (await db.query(await sql('recovery'))).rows;
    const rows = (await db.query(await sql('export'))).rows;
    await db.exec('COMMIT');
    const expected = report.map(r=>[r.version,r.name,r.sql_bytes,r.statements_sha256]);
    assert.deepEqual(expected.map(r=>r.slice(0,3)),manifest.map(r=>r.slice(0,3)));
    const csv = records => '\uFEFF'+[Object.keys(rows[0]),...records.map(r=>Object.values(r))]
      .map(row=>row.map(v=>JSON.stringify(v)).join(',')).join('\r\n');
    assert.deepEqual((await verify(csv(rows.toReversed()),expected)).map(f=>f.sql),originals);
    await assert.rejects(verify(csv(rows)),/Checksum mismatch/);
    await assert.rejects(verify(csv(rows.slice(1)),expected),/Missing/);
    await assert.rejects(verify(csv([...rows,rows[0]]),expected),/Duplicate/);
    rows[0].payload_hex = '00'+rows[0].payload_hex.slice(2);
    await assert.rejects(verify(csv(rows),expected),/Checksum mismatch/);
  } finally { await db.close(); }
});
