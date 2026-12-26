# Schema evidence

**Current recovery status** — [All four Project B scripts were recovered and replayed locally](M1-REPLAY.md). Earlier missing-source observations describe the original checkout. Full service recovery remains open.

Only 202612250001_recording_completion.sql survived. Its partial unique index covers one recording completion per student and resource. It requires an existing mm_student_activity table. The owner later supplied migration history containing the baseline and three additional scripts. They were verified and restored privately.

Run inventory.sql, staging.sql and specialists.sql in supabase/checks against Project B with authorized catalogue access. Check missing rows, overloads, argument names, return types and authenticated execute rights. Compare table columns with queries and Manager field definitions. Check policy expressions, column grants, constraints, triggers and index definitions. Counts alone cannot establish parity.

The owner supplied the original inventory result for Project B. Of 48 names, 47 resolved, including invite_codes. The sole missing name was invites. All 25 routine names existed with at least one authenticated executable overload per name. This does not verify every signature or business permission.

The Student class roster helper read invites and filtered on redeemed_at. It now follows the creation and Manager onboarding paths by reading invite_codes, requiring positive uses and checking the optional expiry. No new table is needed. The Manager module slug remains invites. No active page call to the roster helper was found, so no user-visible incident is inferred.

## Updated Project B inventory

The owner returned the summary from supabase/checks/inventory.sql. Regenerating the inventory from the current source produced byte-identical SQL. The registry includes ten Manager tables omitted by the earlier scan. The obsolete invites reference has been removed.

| Scope | Expected | Missing | Result |
|---|---:|---:|---|
| Public relation names | 57 | 0 | All resolve |
| invite_codes column names | 9 | 0 | All present |
| Public function names | 25 | 0 | All present |
| Function names with an authenticated EXECUTE grant on at least one overload | 25 | 0 | All covered |

The checked invitation columns were id, code, role, class_id, organisation_id, uses_left, expires_at, created_at and created_by. No invitation migration is indicated by these results.

The updated summary resolves the previous ten unknowns. It does not check column types, default values, the full set of overload signatures, or row visibility for a particular user. No service-role access or production connection was used.

The historical report gives 70 public tables, one view, 112 indexes after changes, 325 constraints, 45 baseline routines, five baseline triggers, 313 public policies, seven storage object policies and one private bucket. The view, total index count, constraints, routine count, trigger count and total private bucket count still require catalogue evidence.

## Project B migration history

The owner supplied four recorded rows from the Project B SQL Editor. Each expected name had exactly one nonempty version. The read-only history check now flags a changed version.

| Migration | Recorded version |
|---|---|
| mentora_staging_baseline | 20261225103108 |
| mentora_staging_portal_contract | 20261225103129 |
| mentora_staging_upload_limit | 20261225103252 |
| mentora_staging_column_grants | 20261225103424 |

History confirms registration only. Compare the current definitions and obtain reviewed migration statements before rehearsing a clean install. Do not replay these four migrations on Project B.

## Owner-supplied Project B catalogue results

The project-b-summary.sql result matches the expected 70 public tables, 313 public policies and seven object policies. The private mentora-manager-media bucket allows 10,485,760 bytes and exactly PDF, JPEG, PNG, WebP and ZIP. Manager accepts that maximum. Student payment proofs exclude ZIP and cap files at 5 MiB. The unique index on (student_id, resource_id) has the recording_completed action and recording resource predicate from the surviving migration.

| Function and named inputs | Result | Authenticated EXECUTE | App usage |
|---|---|---|---|
| mm_begin_exam(p_exam uuid) | jsonb | Yes | Start or resume |
| mm_finish_exam(p_attempt uuid, p_answers jsonb) | jsonb | Yes | Submit |
| mm_portal_access() | jsonb | Yes | Student access checks |
| mm_take_upload_slot() | boolean | Yes | Both upload guards |
| save_recording_progress(p_recording uuid, p_seconds integer) | void | No | Unused legacy overload |
| save_recording_progress(p_recording uuid, p_seconds integer, p_completed boolean) | void | Yes | Playback and completion |

Student always sends p_completed, including false. Leave the legacy grant unchanged. No SQL changes were applied. Function result types do not establish JSON field shapes or successful grading. Counts do not establish policy behavior. Anonymous grants, role-specific row visibility, expiry and cross-worker limits require separate evidence.

The last result of inventory.sql summarizes all literal references. Review missing_relations, missing_invite_columns, missing_functions and no_authenticated_overload. Empty arrays confirm the names, checked invitation columns and at least one authenticated overload per function. For signatures and overloads inspect the preceding detailed results separately.
