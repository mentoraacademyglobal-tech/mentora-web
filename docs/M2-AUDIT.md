# M2 user management, authentication and role permissions

First development checkpoint on `feature/lms-m2-user-management`, based on M1 commit `67f2c81`. M2 remains open. No hosted schema change, account activation, email or deployment was needed.

## Staff safety update

The [Project B migration](../supabase/migrations/20261226000100_staff_membership_safety.sql) addresses the first finding below. It is tested locally and pending hosted application. The access review describes the earlier baseline.

- Both RPC signatures enforce the same rules. A staff change updates one active staff row in place or adds one beside family memberships. Parent, student and other academy rows keep their IDs and status. No membership is deleted. Only staff roles are valid targets. Removing staff access or converting a staff member to a student requires a separate workflow.
- Any suspended or archived membership in the target academy blocks assignment. Multiple staff rows require review. The last eligible super admin cannot be demoted. Pending invitations require a verified identity and an eligible inviter and cannot add a second staff role. A later direct assignment expires the earlier pending invitation.
- Manager sends the required guard parameter and returns 503 if the overload is absent. It reports conflicts as 409. Older clients remain subject to the baseline risk until the migration reaches Project B.
- Run only the linked file in the Project B SQL Editor after confirming the four M1 migrations. Record the filename and result in the staging change log. Expect protected_signatures = 5, authenticated_allowed = true and anonymous_denied = true. The SQL Editor does not automatically record CLI migration history. Keep staff writes paused on older clients until verified.
- Run npm test --prefix scripts for the isolated fixture. The private replay additionally checks the real Project B baseline, including has_role and is_guardian_of before and after reassignment. The migration was applied twice in memory. No hosted accounts were changed. Historical lost memberships cannot be inferred or restored by this change.

## Access review

| Area | Existing behavior and changes | Remaining verification |
| --- | --- | --- |
| Manager identity | Supabase authenticates the user. Login processes pending invitations and checks active staff membership. If setup or authorization fails after authentication, the client requests local sign-out. Server pages share a request-scoped identity and APIs recheck membership. | Verify session refresh, password recovery, sign-out failure and suspension during a live session. |
| Staff permissions | Super admins and admins have broad module access. Only super admins can write admins or roles. Academic, finance, content and inventory staff and teachers have module-specific grants in manager/src/lib/permissions.ts. Page guards now check direct URLs. Generic module controls use the server write decision. | Compare each grant with database policies and each specialized workspace. Check read-only student access, exports and dashboard metrics including revenue. |
| Directories | Student, tutor, staff and role lists support active, suspended and archived filters within the selected organisation. Profile rows retain both user and membership IDs. | Verify multi-role users, pagination and profile visibility with synthetic accounts under hosted RLS. |
| Staff invitations | The form requires an explicit role and confirmation. It distinguishes immediate assignment from a pending verified email. The pending path requires a verified identity, a still-authorized inviter and no inactive membership in that academy. | Review immediate assignments before adding role editing. Test expired and revoked invitations and last-owner protection. |
| Student and parent | Existing student flows use portal access, invitation codes and student status changes. Student role lookup can lose the organisation associated with a role. | Test linked learner isolation, dual roles and separate parent and teacher journeys end to end. |

## Decisions needed before broader rollout

1. **Protect existing memberships first.** In the recovered Project B baseline, mm_invite_staff can immediately call mm_update_staff_role for an existing verified member. The latter replaces non-student memberships with one active staff membership. This can remove parent access or reactivate a suspended member. Confirmation warns about replacement. It does not enforce a database safeguard. Preserve unrelated roles and require a separate audited reactivation decision. Test the change in isolation before applying any migration.
2. **Keep roles tied to the selected academy.** Manager requireManager prioritizes roles across up to 100 active memberships. Student getUserRoles deduplicates roles and requireAdmin selects an active match. Define explicit academy selection and validate the same organisation and role on every request.
3. **Minimize data by role.** Dashboard queries span multiple domains and rely on database restrictions. Test individual cards and specialized workspace controls against API and database decisions before widening access.

## Evidence

- Manager lint, TypeScript, build and 63 tests passed, including 28 new page permission, directory and login cases. These use test doubles for identity and queries.
- The generated inventory matched supabase/checks/inventory.sql. All nine signed-out smoke checks passed with local production builds configured for Project B. Staff, roles, student detail and settings pages returned streamed login redirects. The unauthenticated staff API returned 403.
- scripts/replay-project-b.mjs verified and replayed four Project B migrations in memory, restored 20 sample rows and a PNG, and validated the inventory and existing access checks. New tests rejected an admin and an owner outside their academy, deferred acceptance until email verification and confirmed one active teacher membership and one acceptance audit entry across retries.
- Local Auth and Storage fixtures cannot establish hosted session behavior. Live authenticated M2 testing is outstanding. Use synthetic Project B accounts only and disable them after the run. Keep the temporary M1 admin key revoked.
