"""Inventory literal Supabase references. Dynamic queries need manual review."""
import re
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
if not {'memberships', 'recordings', 'mm_student_activity'} <= tables:
    raise SystemExit('Missing core relations')
if not {'mm_portal_access', 'mm_begin_exam', 'mm_finish_exam',
        'save_recording_progress', 'mm_take_upload_slot'} <= functions:
    raise SystemExit('Missing core RPCs')
print('-- Generated from literal references by scripts/schema-contract.py')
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
