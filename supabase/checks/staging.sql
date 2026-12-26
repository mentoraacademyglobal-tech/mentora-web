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
