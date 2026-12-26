-- Read only. Run exclusively in the Project B SQL editor.
WITH expected(name) AS (VALUES ('mentora_staging_baseline'),
 ('mentora_staging_portal_contract'), ('mentora_staging_upload_limit'),
 ('mentora_staging_column_grants'))
SELECT name, version FROM expected LEFT JOIN supabase_migrations.schema_migrations USING (name);

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets WHERE id = 'mentora-manager-media';

SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'
 AND tablename = 'mm_student_activity';
SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns
 WHERE table_schema = 'public' ORDER BY table_name, ordinal_position;
SELECT conrelid::regclass, conname, pg_get_constraintdef(oid) FROM pg_constraint
 WHERE connamespace = 'public'::regnamespace;
SELECT tgrelid::regclass, tgname, tgenabled FROM pg_trigger
 WHERE NOT tgisinternal AND tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace);
SELECT schemaname, tablename, policyname, roles, cmd FROM pg_policies
 WHERE schemaname IN ('public','storage');
SELECT grantee,table_name,column_name,privilege_type FROM information_schema.column_privileges
 WHERE table_schema='public' AND grantee IN ('authenticated','anon');

-- Compare these counts with the historical handover, then review definitions.
SELECT
 (SELECT count(*) FROM pg_tables WHERE schemaname='public') AS tables,
 (SELECT count(*) FROM pg_views WHERE schemaname='public') AS views,
 (SELECT count(*) FROM pg_indexes WHERE schemaname='public') AS indexes,
 (SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace) AS constraints,
 (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace) AS routines,
 (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN
    (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace)) AS triggers,
 (SELECT count(*) FROM pg_policies WHERE schemaname='public') AS public_policies,
 (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects') AS object_policies,
 (SELECT count(*) FROM storage.buckets WHERE NOT public) AS private_buckets;
