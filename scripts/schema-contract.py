"""Inventory literal Supabase references and Manager module tables (Node 24)."""
import json
import re
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
tables, functions = set(), set()
for app in ('student', 'manager'):
    for path in (root / app / 'src').rglob('*.ts*'):
        if '.test.' in path.name:
            continue
        source = path.read_text()
        tables.update(re.findall(r"""(?:\.from\(\s*|\btable:\s*)['"]([a-z_][a-z_0-9]*)['"]""", source))
        functions.update(re.findall(r"""\.rpc\(\s*['"]([a-z_][a-z_0-9]*)['"]""", source))
# Generic Manager endpoints call from(ctx.module.table). Read the registry
# directly so descriptions, aliases and table overrides remain unambiguous.
registry = subprocess.check_output([
    'node', '--input-type=module', '-e',
    "import {modules} from './manager/src/lib/modules.ts'; "
    "console.log(JSON.stringify(modules.map(m => m.table)));",
], cwd=root, text=True)
for table in json.loads(registry):
    if not isinstance(table, str) or not re.fullmatch(r'[a-z_][a-z_0-9]*', table):
        raise SystemExit('Invalid Manager module table')
    tables.add(table)
if not {'memberships', 'recordings', 'mm_student_activity', 'invite_codes'} <= tables:
    raise SystemExit('Missing core relations')
if not {'mm_portal_access', 'mm_begin_exam', 'mm_finish_exam',
        'save_recording_progress', 'mm_take_upload_slot'} <= functions:
    raise SystemExit('Missing core RPCs')
print('-- Generated from source references and Manager modules by scripts/schema-contract.py')
print('WITH expected(name) AS (VALUES ' + ', '.join("('%s')" % t for t in sorted(tables)) + ')')
print("""SELECT name, to_regclass('public.' || name) IS NOT NULL AS present,
       c.relrowsecurity AS rls, c.relkind AS kind
FROM expected LEFT JOIN pg_class c ON c.oid = to_regclass('public.' || name)
ORDER BY name;""")
print('WITH expected(name) AS (VALUES ' + ', '.join("('%s')" % f for f in sorted(functions)) + ')')
print("""SELECT name, pg_get_function_identity_arguments(p.oid) AS arguments,
       pg_get_function_result(p.oid) AS result,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
FROM expected LEFT JOIN pg_proc p ON p.proname = name AND p.pronamespace = 'public'::regnamespace
ORDER BY name;""")

# The SQL editor shows the last result. Summarize all expected names in one row.
print("WITH relations(name) AS (VALUES " + ", ".join("('%s')" % t for t in sorted(tables)) + "),")
print("routines(name) AS (VALUES " + ", ".join("('%s')" % f for f in sorted(functions)) + ")")
print("""SELECT
  (SELECT count(*) FROM relations) AS expected_relations,
  ARRAY(SELECT name FROM relations WHERE to_regclass('public.' || name) IS NULL
        ORDER BY name) AS missing_relations,
  ARRAY(SELECT col FROM unnest(ARRAY['id','code','role','class_id','organisation_id',
        'uses_left','expires_at','created_at','created_by']) AS required(col)
        WHERE NOT EXISTS (
          SELECT 1 FROM pg_attribute a
          WHERE a.attrelid = to_regclass('public.invite_codes')
            AND a.attname = col AND a.attnum > 0 AND NOT a.attisdropped
        ) ORDER BY col) AS missing_invite_columns,
  (SELECT count(*) FROM routines) AS expected_routines,
  ARRAY(SELECT name FROM routines r WHERE NOT EXISTS (
    SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = r.name AND p.prokind = 'f'
  ) ORDER BY name) AS missing_functions,
  ARRAY(SELECT name FROM routines r WHERE EXISTS (
    SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = r.name AND p.prokind = 'f'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = r.name AND p.prokind = 'f'
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ) ORDER BY name) AS no_authenticated_overload;""")
