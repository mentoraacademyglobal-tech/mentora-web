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

## Verification

Manager lint, types, build and 105 tests passed, including ten route tests using the Supabase client with simulated HTTP responses. All 18 signed-out smoke checks passed, including four rejected Manager write requests. A transaction on an isolated restore of Project B exercised actual database policies, denied student and academic admin edits and verified student class access through pause, leave and reactivation. The transaction rolled back. No hosted data changes or new credentials were needed.

## Next work

1. Review the database boundary across manual writes, invoice approval and invitation redemption. The baseline allows an academy admin to write enrolments through RLS. Manager eligibility checks and writes are separate requests. They do not enforce eligibility on direct database writes or prevent a concurrent class or membership change. Invoice approval can reactivate on conflict. Invitation redemption inserts on conflict do nothing. Define these transitions before adding transactional database enforcement and auditing.
2. Verify persisted changes in both portals with synthetic Project B identities. Exercise class selection beyond the current 500-class limit and test desktop and mobile layouts.
3. Review class creation, subject and batch mapping, teacher assignments, timetable conflicts and verified attendance. Session join logs alone do not establish attendance.
