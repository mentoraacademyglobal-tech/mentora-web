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

## Next work

1. Run the entire migration in Project B SQL Editor as postgres. It requires no Cloud admin key. Expect no errors and four true fields for enrolment safeguards, payment approval and refund, invitation redemption and fixture rollback. The migration commits the protections and rolls back only its temporary test records. Stop on any error and retain the error code.
2. Verify persisted changes in both portals with synthetic Project B identities. Exercise class selection beyond the current 500-class limit and test desktop and mobile layouts.
3. Review class creation, subject and batch mapping, teacher assignments, timetable conflicts and verified attendance. Session join logs alone do not establish attendance.
