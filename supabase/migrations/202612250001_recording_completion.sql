-- Apply before rolling out the progress endpoint. If creation fails because of
-- historical duplicates, review those audit rows before choosing what to retain.
-- This migration deliberately does not delete or rewrite historical activity.
CREATE UNIQUE INDEX IF NOT EXISTS mm_student_activity_recording_completed_once
  ON public.mm_student_activity (student_id, resource_id)
  WHERE action = 'recording_completed' AND resource_type = 'recording';
