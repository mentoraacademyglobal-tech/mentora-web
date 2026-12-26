# Schema evidence

Only 202612250001_recording_completion.sql survived. Its partial unique index covers one recording completion per student and resource. It requires an existing mm_student_activity table. No baseline DDL or hosted migration has been recovered.

Run inventory.sql, staging.sql and specialists.sql in supabase/checks against Project B with authorized catalogue access. Check missing rows, overloads, argument names, return types and authenticated execute rights. Compare table columns with queries and Manager field definitions. Check policy expressions, column grants, constraints, triggers and index definitions. Counts alone cannot establish parity.

The generated inventory identifies 48 literal relation candidates and 25 RPC names. Dynamic names and columns require separate review. The app expects mm_take_upload_slot() to return a boolean. Any other response blocks uploads pending reconciliation.

The historical report gives 70 public tables, one view, 112 indexes after changes, 325 constraints, 45 baseline routines, five baseline triggers, 313 public policies, seven storage object policies and one private bucket. None has been reconfirmed. Verify bucket limit 10485760 and allowed types PDF, JPEG, PNG, WebP and ZIP.

Compare migration names mentora_staging_baseline, mentora_staging_portal_contract, mentora_staging_upload_limit and mentora_staging_column_grants with the hosted versions. Retrieve and review the original statements and current definitions before reconstructing files. Record version, source, differences and replay results. Preserve private exam snapshots. Do not replace the database functions with test doubles in deployment.
