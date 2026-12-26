-- Project B only. Returns metadata without reading student records or executing app routines.
WITH wanted(name) AS (
  VALUES ('mm_portal_access'), ('mm_take_upload_slot'), ('mm_begin_exam'),
         ('mm_finish_exam'), ('save_recording_progress')
)
SELECT
  (SELECT count(*) FROM pg_tables WHERE schemaname='public') AS public_tables,
  (SELECT count(*) FROM pg_policies WHERE schemaname='public') AS public_policies,
  (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects') AS storage_policies,
  (SELECT jsonb_build_object('private', NOT b.public, 'bytes', b.file_size_limit,
          'types', b.allowed_mime_types)
   FROM storage.buckets b WHERE b.id='mentora-manager-media') AS media,
  (SELECT indexdef FROM pg_indexes WHERE schemaname='public'
    AND tablename='mm_student_activity'
    AND indexname='mm_student_activity_recording_completed_once') AS completion_index,
  (SELECT jsonb_agg(jsonb_build_object('name', w.name,
      'arguments', pg_get_function_identity_arguments(p.oid),
      'result', pg_get_function_result(p.oid),
      'authenticated_execute', has_function_privilege('authenticated',p.oid,'EXECUTE'))
      ORDER BY w.name,p.oid)
   FROM wanted w LEFT JOIN pg_proc p
   ON p.pronamespace='public'::regnamespace AND p.proname=w.name) AS routines;
