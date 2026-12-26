# Schema evidence

Only 202612250001_recording_completion.sql survived. Its partial unique index covers one recording completion per student and resource. It requires an existing mm_student_activity table. No baseline DDL or hosted migration has been recovered.

Run inventory.sql, staging.sql and specialists.sql in supabase/checks against Project B with authorized catalogue access. Check missing rows, overloads, argument names, return types and authenticated execute rights. Compare table columns with queries and Manager field definitions. Check policy expressions, column grants, constraints, triggers and index definitions. Counts alone cannot establish parity.

The generated inventory identifies 48 literal relation candidates and 25 RPC names. Dynamic names and columns require separate review. The app expects mm_take_upload_slot() to return a boolean. Any other response blocks uploads pending reconciliation.

The historical report gives 70 public tables, one view, 112 indexes after changes, 325 constraints, 45 baseline routines, five baseline triggers, 313 public policies, seven storage object policies and one private bucket. None has been reconfirmed. Verify bucket limit 10485760 and allowed types PDF, JPEG, PNG, WebP and ZIP.

## Project B migration history

The owner supplied four recorded rows from the Project B SQL Editor. Each expected name had exactly one nonempty version. The read-only history check now flags a changed version.

| Migration | Recorded version |
|---|---|
| mentora_staging_baseline | 20261225103108 |
| mentora_staging_portal_contract | 20261225103129 |
| mentora_staging_upload_limit | 20261225103252 |
| mentora_staging_column_grants | 20261225103424 |

History confirms registration only. Compare the current definitions and obtain reviewed migration statements before rehearsing a clean install. Do not replay these four migrations on Project B.

For a compact first comparison, run supabase/checks/project-b-summary.sql in Project B. Its single metadata row includes five RPC signatures and authenticated grants, the media configuration, policy counts and the recording index. The query passed a synthetic PGlite rehearsal. Live results remain pending.
