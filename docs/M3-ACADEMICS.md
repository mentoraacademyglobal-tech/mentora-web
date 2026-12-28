# M3 · Academic management

Started from M2 commit `038c6d7` on `feature/lms-m3-academic-management`. M2 focused on identity and permissions, leaving academic operations from the original plan for this milestone. The first change covers manual Manager enrolment writes.

## Manual enrolments

| Operation | Manager behavior |
|---|---|
| Add a class | Require an active student membership and an active or published class in the selected academy. The database unique key rejects duplicates. A conflict returns 409 and preserves the existing status. |
| Reactivate | Use the existing enrolment and check eligibility again. An explicit activation clears the end date. |
| Pause or leave | Retain history. Allow closure even if membership or class eligibility has changed. Leaving sets the UTC end date. |
| Concurrent change | The update checks the academy, class, student, row ID and status read by the server. An intervening status change returns 409. |
| Permission boundary | Admin and super admin retain manual write access. No new grants. |

The Student Workspace excludes existing enrolments from the new class picker. The general Enrolments module and Student Workspace share the same write functions. Existing enrolments are not rewritten. The active and published class states are an initial product assumption based on the existing course editor.

## Database safeguards

The [Project B migration](../supabase/migrations/20261227000100_enrolment_safeguards.sql) installs a write guard and audit trigger, restricts manual writes to permitted columns and replaces the two existing RPCs with their Project B signatures. Existing RLS policies remain in force. Enrolment records cannot be deleted through the authenticated role. The database sets the departure date, protects the row identity and validates payment links. Inserts and transitions into active status lock and check the academy class and student memberships. Pauses and departures remain possible after a suspension. The migration does not retroactively change existing enrolments or revoke access when a class is archived.

| Event | Transaction outcome |
|---|---|
| New class invoice approved | Create one eligible enrolment funded by that invoice. Approval retries are idempotent. |
| Another invoice approved while active | Keep the existing manual grant or funding source. |
| Paused or departed enrolment | Block automatic activation. Approval stays pending and a new student class invite remains unused. An administrator must review the existing enrolment. |
| Funding invoice refunded | Transfer funding to another approved invoice if available. Preserve inactive status. With no replacement, end active invoice-funded access. Manual grants remain independent. |
| Eligible student class invite | Create membership if needed and ensure active class access. Record one redemption and spend one use. A retry by that same user returns the prior result even after the last use, subject to the expiry and account checks. |
| Ineligible target | Roll back the failed operation including new membership, invoice review, redemption and audit changes. |

## Verification and staging handoff

The migration passed twice on an isolated Project B restore. Before and after snapshots matched for enrolments, memberships, invoices, invite codes, redemptions and audit rows. A separate CI test uses a minimal in-memory database. Both run the embedded synthetic transaction with authenticated roles and confirm rollback. The restore also verified admin-only changes and the learner access lifecycle. These tests exercise sequential retries. Concurrent transactions still need a separate stress test.

Both portals passed lint and builds. Manager passed 107 tests, Student 127, scripts 19 and signed-out smoke checks 18. No live authenticated writes were performed.

## Project B enrolment result

The supplied SQL output matches all four expected fields. The transaction sets its success marker only after the synthetic checks and rollback. The replay reproduced those results and preserved the existing snapshots. The rollback covers fixtures, while the migration commits the guards. No independent hosted catalog read or real payment processing was performed.

## Classes, batches and teacher scope

The [class migration](../supabase/migrations/20261227000200_class_integrity.sql) keeps batches as the class term. Creation rejects ambiguous subject names. New or changed subject links require a published version in the same academy. Automatic selection uses the newest published version by creation time with ID as the tie-breaker. A new subject can still receive its initial published syllabus. An existing subject with only draft or retired versions must be published first. Existing classes are not reassigned.

A lead tutor is descriptive. Only an explicit assignment grants teaching access. The migration requires active academy teachers, rejects cross-academy assignments and tests teacher invitation redemption and suspension. It checks new assignments without rewriting history.

Class Workspace now searches active students in pages of 25. Adding a student always creates a new enrolment. Pause, end and reactivate each require explicit confirmation. Use the main directory for records beyond the most recent 100 in a class. Write controls follow the Manager role.

Manager lint, type checking, build and 113 tests passed. All 18 signed-out smoke checks passed. Local Chromium at 390 and 1366 pixels with synthetic responses verified search, pagination, separate add and reactivate requests, and teacher restrictions. The isolated replay applied the class migration twice, compared existing rows and passed the enrolment lifecycle checks afterward.

The supplied Project B class result confirms subject and syllabus integrity, batch mapping, teacher scope and fixture rollback. The isolated restore reproduced all four results. The hosted evidence comes from the supplied SQL output.

## Timetable and attendance

The [timetable migration](../supabase/migrations/20261227000300_timetable_attendance.sql) checks new lessons and changes to times or cancellation status. Back-to-back sessions are allowed. Overlapping scheduled lessons within one academy are blocked for the same class, explicit teacher or lead tutor. Teacher assignments also check current and future collisions. Historical schedules are left intact. A lead tutor still needs an explicit teaching assignment to access a roster. Manager returns a conflict message and saves meeting link edits and lesson changes atomically.

Manager → Attendance lists started, uncancelled lessons in groups of 30. Admins, super admins, academic admins and assigned teachers can mark present, late, absent or excused. The register uses currently active learners whose enrolment started by the lesson date. A learner who later leaves or is suspended drops out of the current roster. Their marks remain stored. First joins are evidence only. A correction records the actor and both values. Repeating a mark creates no duplicate audit entry. Recorded attendance prevents rescheduling or cancelling the lesson. The register does not populate report cards.

The isolated Project B restore applied the migration twice and preserved existing session rows. Tests checked overlapping edits, back-to-back lessons, cancellations, instructor conflicts, academy boundaries, assignment scope, suspension, future sessions, self-marking, first joins, corrections, direct grants and fixture rollback. Manager build, types, lint, 120 Manager tests, 19 script tests and 19 signed-out smoke checks passed. Local Chromium checks with simulated responses at 390 and 1366 pixels verified that joins start unmarked and staff can record and correct a mark.

The supplied Project B SQL output confirms timetable conflicts, attendance scope, corrections and fixture rollback. The isolated replay reproduced the results twice. The hosted results were supplied by the owner.

## Attendance reporting

After the [report migration](../supabase/migrations/20261227000400_attendance_report.sql), open Manager → Attendance → Attendance report. Choose the inclusive UTC dates and optionally search for a class, batch or learner. Run the report and expand a learner to review lesson dates, titles and current marks. The default period is 30 days and the maximum is 366 days. Filters use the lesson start time.

Each row represents one learner in one class. Overall counts and the rate use all matches across pages of 50. The rate is 100 × (present + late) / (present + late + absent), rounded to one decimal place. Excused marks are counted separately. With no eligible marks the rate is undefined. Unmarked lessons and join timestamps contribute nothing. A high percentage can reflect an incomplete register. This report does not estimate historic enrolment or write report cards.

Admins, super admins and academic admins can review the selected academy. Teachers can review only their currently assigned classes. A learner's previously recorded marks remain in history after an enrolment pause. Corrections replace the displayed mark and the audit log keeps the change history. Report access is read-only through the authenticated function.

The isolated Project B restore applied the migration twice and preserved the original session rows. Synthetic checks verified corrected marks, retained history, search, UTC boundaries, page totals, academy and teacher scope, denied access and rollback. Browser checks used synthetic responses at 390 and 1366 pixels and covered history, pagination, excused-only marks, filter changes and returning to the register.

## Project B authenticated verification

Both local portals used the live Project B Auth and REST endpoints. The read-only Auth admin and database preflight passed. The first run stopped at Manager login because Chromium did not trust the Cloud proxy CA. The runner disabled both accounts. A fresh run with the environment certificate in a temporary browser profile passed. The runner now verifies browser connectivity before provisioning users. A separate preflight confirmed that the temporary certificate store is removed afterward. TLS verification remains enabled.

| Check | Live result |
|---|---|
| Manager and Student access | Both signed in, selected academies, switched academies and logged out. Supabase rejected the Manager refresh token before account cleanup. |
| Enrolment and scheduling | Batch A was created, duplicate enrolment was rejected, and parallel lesson requests returned one 201 and one 409. An independent query confirmed one lesson. |
| Student timetable | The lesson appeared, disappeared on pause, returned on explicit reactivation and stayed hidden in the other academy. |
| Attendance | Repeating absent and correcting to late produced exactly two audit events. The report showed one late mark, including after a pause. Cancellation of a marked lesson was blocked. |
| Permissions | Finance staff and suspended teachers were denied. An unassigned teacher had no records. The assigned teacher saw the corrected lesson in Manager. Cross-academy data remained isolated. |

Project B denied the admin REST client's direct attendance table read with HTTP 403 (42501). The authenticated report provided the final mark. No extra table grants were added. A second read of the two synthetic runs verified four banned accounts and eight suspended memberships. Synthetic records remain in their isolated academies. No prior accounts were enabled. These checks cover two simultaneous requests, with no claim about sustained load or separate database connections.

## Large academies and concurrent scheduling

The Student Workspace class picker searches class names and batch terms within the selected academy. It pages eligible classes 25 at a time in name and ID order, excluding existing enrolments of every status before paging. Enrolment and invoice labels now come from their linked class, so display and reactivation eligibility are independent of the picker page. This change needs no new database migration.

With 526 synthetic classes, local Chromium at 390 and 1366 pixels reached page 21, searched for the final batch, cleared an earlier selection and submitted the intended class. Manager lint, type checking, build and 139 tests passed. All 19 script tests and 11 offline runner checks passed. The isolated Project B replay passed after extracting the shared platform fixtures.

The separate [concurrency test](../scripts/project-b-concurrency.mjs) ran against a temporary PostgreSQL 17.12 cluster on a private Unix socket. It verified the four supplied Project B migration checksums and applied the M2 and M3 migrations. Eight distinct database connections competed over 20 time slots, alternating same-class and shared-teacher conflicts. Exactly 20 writes succeeded and 140 returned the expected conflict. A teacher assignment waiting on another transaction saw the newly committed schedule and was rejected. An adjacent session succeeded. This is a bounded concurrency test. It does not measure hosted capacity.

To repeat locally, use a non-root account with PostgreSQL 17 tools on PATH and the Node pg driver available to the script (tested with pg 8.23.1). Run `node scripts/project-b-concurrency.mjs /path/to/private-project-b.csv`. Keep the export outside Git. The script shuts down its own cluster and removes its temporary directory.

## Project B reporting evidence and live test readiness

The owner supplied all four success flags from the reporting migration. These match the checks for totals, scope, corrected history and fixture rollback. The isolated replay reproduced all four twice. Project B accepted its publishable key and rejected both anonymous attendance calls with permission errors. All 22 smoke checks passed, including the signed-out Manager register and report. Both local portal login pages passed the browser runner's startup checks.

At the preparation checkpoint the active environment had no temporary admin binding. The 11 offline runner tests include a simulated failure of the M3 journey with verification of account bans and membership suspension.

With the temporary Project B secret available, run `python3 -B scripts/project_b_sessions.py --check` followed by `python3 -B scripts/project_b_sessions.py --m3` from the repository root. Use local builds configured for Project B. The runner provisions two isolated academies and two new synthetic identities. It checks overlapping submissions via concurrent HTTP requests, roster changes, corrected attendance, Student timetable visibility, permissions, academy isolation and logout. It attempts to ban both accounts, rotate their passwords and suspend all memberships in a finally block. Confirm the cleanup message even when a test fails. Synthetic academic records remain in the isolated test academies. See the isolated PostgreSQL results above for the separate connection checks.

## Final M3 verification

Live run `m3-975d6d29efdbf8ab` passed on the local portals connected to Project B. Batch search returned the intended class. The admin workspace displayed its name and eligibility after enrolment. Active and paused enrolments were excluded from new options. Duplicate protection, parallel booking, timetable changes, attendance history, teacher permissions, academy switching and logout passed again. Supabase rejected Manager session renewal. Both new accounts were banned and all four memberships were verified suspended. Synthetic academic records remain isolated in their test academies.

## Staging sign-off

M3 closed on Project B. The owner confirmed revoking the Supabase admin key. The active Cloud instance matched the latest published configuration. The draft, instance configuration and runtime had no temporary admin binding. The admin preflight stopped before making a network request. The removed key was unavailable for an independent revocation test. No temporary accounts were reactivated during closeout.

The [GitHub checks for 7a94de8](https://github.com/mentoraacademyglobal-tech/mentora-web/actions/runs/52228926862) passed for both portals and contracts. The staging sign-off covers the workflows and bounded concurrency tests described above. Production release and merging require separate approval.
