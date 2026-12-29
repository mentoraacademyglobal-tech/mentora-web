-- Read-only. All flags must be true after the M4 migrations.
with routines as (
  select p.proname,p.pronargs,has_function_privilege('anon',p.oid,'execute') anon,has_function_privilege('authenticated',p.oid,'execute') signed_in,p.prosecdef definer,p.proconfig from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('mm_coursework','mm_guardian_progress','mm_guardian_access','get_recording_playback','can_view_recording','mentora_learner_recording','save_recording_progress','mm_inbox','mm_discussion','mm_updates','mm_can_discuss','mm_begin_exam','mm_finish_exam') order by 1,2
), relations as (
  select relname,relrowsecurity rls,has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE') anon,has_table_privilege('authenticated',oid,'SELECT') readable,has_table_privilege('authenticated',oid,'INSERT,UPDATE,DELETE') writable from pg_class where relkind='r' and (relnamespace='mentora_mail'::regnamespace or (relnamespace='public'::regnamespace and relname in ('mm_coursework_versions','mm_forum_posts','mm_forum_threads','recording_progress','mm_student_activity','recording_sources','mm_exam_questions','mm_exam_attempts','guardianships','mm_announcements','mm_assessments'))) order by 1
)
select
 (select count(*)=14 and bool_and(not anon and definer and 'search_path=""'=any(proconfig)
   and signed_in=(proname<>'mentora_learner_recording' and (proname<>'save_recording_progress' or pronargs=3)))
   from routines) as routine_permissions,
 (select count(*)=14 and bool_and(rls and not anon) from relations) as row_security,
 (select bool_and(not readable and not writable) from relations
    where relname in ('mm_coursework_versions','decisions','messages','receipts'))
   and not has_schema_privilege('authenticated','mentora_mail','usage')
   and not has_schema_privilege('authenticated','mentora_exam_private','usage') as private_data,
 (select bool_and(not writable) from relations
   where relname in ('mm_forum_threads','mm_forum_posts','recording_progress')) as protected_writes,
 (select count(*)=1 and bool_and(not public and file_size_limit=10485760)
    from storage.buckets where id='mentora-manager-media') as private_media;
