-- Generated from source references and Manager modules by scripts/schema-contract.py
WITH expected(name) AS (VALUES ('boards'), ('class_teachers'), ('classes'), ('enrolments'), ('guardianships'), ('invite_codes'), ('memberships'), ('mm_academy_settings'), ('mm_announcements'), ('mm_assessments'), ('mm_audit_logs'), ('mm_coin_accounts'), ('mm_exam_attempts'), ('mm_exam_questions'), ('mm_exams'), ('mm_forum_posts'), ('mm_forum_threads'), ('mm_gallery'), ('mm_grades'), ('mm_group_members'), ('mm_invoices'), ('mm_merchandise_orders'), ('mm_notification_templates'), ('mm_points_accounts'), ('mm_products'), ('mm_recording_entitlements'), ('mm_recording_orders'), ('mm_report_cards'), ('mm_resources'), ('mm_reward_transactions'), ('mm_student_activity'), ('mm_student_groups'), ('mm_student_presence'), ('mm_testimonials'), ('mm_tute_categories'), ('mm_tute_coupons'), ('mm_tute_orders'), ('mm_tutes'), ('mm_types'), ('mm_video_catalog'), ('mm_video_entitlements'), ('mm_video_tickets'), ('mm_videos'), ('organisations'), ('profiles'), ('qualifications'), ('recording_chapters'), ('recording_nodes'), ('recording_progress'), ('recording_sources'), ('recordings'), ('session_joins'), ('session_meetings'), ('sessions'), ('student_registration_details'), ('subjects'), ('syllabus_nodes'), ('syllabus_versions'))
SELECT name, to_regclass('public.' || name) IS NOT NULL AS present,
       c.relrowsecurity AS rls, c.relkind AS kind
FROM expected LEFT JOIN pg_class c ON c.oid = to_regclass('public.' || name)
ORDER BY name;
WITH expected(name) AS (VALUES ('get_recording_playback'), ('join_session'), ('mentora_create_class_simple'), ('mm_accept_staff_invitations'), ('mm_adjust_reward'), ('mm_attendance_report'), ('mm_begin_exam'), ('mm_can_download_tute'), ('mm_coursework'), ('mm_create_purchase'), ('mm_discussion'), ('mm_edit_lesson'), ('mm_finish_exam'), ('mm_fulfill_order'), ('mm_get_or_create_settings'), ('mm_guardian_progress'), ('mm_inbox'), ('mm_invite_staff'), ('mm_order_printed_tute'), ('mm_payment_summary'), ('mm_portal_access'), ('mm_quote_tute'), ('mm_review_purchase'), ('mm_session_attendance'), ('mm_set_student_status'), ('mm_student_heartbeat'), ('mm_take_upload_slot'), ('mm_update_academy_settings'), ('mm_update_staff_role'), ('mm_update_student_profile'), ('mm_updates'), ('redeem_invite'), ('save_recording_progress'))
SELECT name, pg_get_function_identity_arguments(p.oid) AS arguments,
       pg_get_function_result(p.oid) AS result,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
FROM expected LEFT JOIN pg_proc p ON p.proname = name AND p.pronamespace = 'public'::regnamespace
ORDER BY name;
WITH relations(name) AS (VALUES ('boards'), ('class_teachers'), ('classes'), ('enrolments'), ('guardianships'), ('invite_codes'), ('memberships'), ('mm_academy_settings'), ('mm_announcements'), ('mm_assessments'), ('mm_audit_logs'), ('mm_coin_accounts'), ('mm_exam_attempts'), ('mm_exam_questions'), ('mm_exams'), ('mm_forum_posts'), ('mm_forum_threads'), ('mm_gallery'), ('mm_grades'), ('mm_group_members'), ('mm_invoices'), ('mm_merchandise_orders'), ('mm_notification_templates'), ('mm_points_accounts'), ('mm_products'), ('mm_recording_entitlements'), ('mm_recording_orders'), ('mm_report_cards'), ('mm_resources'), ('mm_reward_transactions'), ('mm_student_activity'), ('mm_student_groups'), ('mm_student_presence'), ('mm_testimonials'), ('mm_tute_categories'), ('mm_tute_coupons'), ('mm_tute_orders'), ('mm_tutes'), ('mm_types'), ('mm_video_catalog'), ('mm_video_entitlements'), ('mm_video_tickets'), ('mm_videos'), ('organisations'), ('profiles'), ('qualifications'), ('recording_chapters'), ('recording_nodes'), ('recording_progress'), ('recording_sources'), ('recordings'), ('session_joins'), ('session_meetings'), ('sessions'), ('student_registration_details'), ('subjects'), ('syllabus_nodes'), ('syllabus_versions')),
routines(name) AS (VALUES ('get_recording_playback'), ('join_session'), ('mentora_create_class_simple'), ('mm_accept_staff_invitations'), ('mm_adjust_reward'), ('mm_attendance_report'), ('mm_begin_exam'), ('mm_can_download_tute'), ('mm_coursework'), ('mm_create_purchase'), ('mm_discussion'), ('mm_edit_lesson'), ('mm_finish_exam'), ('mm_fulfill_order'), ('mm_get_or_create_settings'), ('mm_guardian_progress'), ('mm_inbox'), ('mm_invite_staff'), ('mm_order_printed_tute'), ('mm_payment_summary'), ('mm_portal_access'), ('mm_quote_tute'), ('mm_review_purchase'), ('mm_session_attendance'), ('mm_set_student_status'), ('mm_student_heartbeat'), ('mm_take_upload_slot'), ('mm_update_academy_settings'), ('mm_update_staff_role'), ('mm_update_student_profile'), ('mm_updates'), ('redeem_invite'), ('save_recording_progress'))
SELECT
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
  ) ORDER BY name) AS no_authenticated_overload;
