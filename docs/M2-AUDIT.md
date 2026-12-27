# M2 user management, authentication and role permissions

First development checkpoint on `feature/lms-m2-user-management`, based on M1 commit `67f2c81`. M2 remains open. No hosted schema change, account activation, email or deployment was needed.

## Student academies and specialist access

The Project B operator returned five successful results for the staff assignment check, including the parent and guardian link, suspension, archive and rollback. This assumes the whole block ran successfully because the original final SELECT printed constants. The revised [staff check](../supabase/checks/project-b-staff-safety.sql) requires a transaction-local success marker set after rollback checks. The isolated replay verified both the full script and that its final SELECT alone returns no rows.

Student academy options come from active student memberships joined to organisations visible through RLS. A single eligible academy opens automatically. Multiple options or a lost selection require a choice. An account without a student academy can still use identity and invitation flows. The selection is stored in a user-bound HTTP-only cookie. Student API fetches carry the academy displayed in that tab. The server checks the selection against current membership and scopes PostgREST reads, writes and resource RPC targets. Global profile and identity operations remain account-level. New resource RPCs need an explicit mapping in academyFetch.ts. Database RLS remains necessary for direct API clients.

Manager now provides specialist views of the student workspace. Teachers see visible enrolments, academic administrators also see report cards and finance administrators see invoices. Inventory and content staff cannot open individual student records. Specialist views exclude the admin registration, reward, activity and account editing tools. Inventory order dispatch is separate from payment review. Reward adjustments require administrator access. Payment and reward targets are checked against the selected academy.

### Project B SQL verification and browser testing

The Project B operator reported two academy wallet keys and both direct deletion and direct update denied. The [migration](../supabase/migrations/20261226000200_academy_wallets.sql) also checks synthetic finance denial and administrator adjustments before commit. The [academy check](../supabase/checks/project-b-academies.sql) returned academy isolation, suspension and rollback true with five sampled roles. The full batch must run without errors. This checks the database role helper and visibility through RLS. It does not prove browser login or every module permission.

The private restore reproduced both results. Reapplying the migration preserved existing wallet and reward transaction rows. New student memberships receive distinct academy wallets. Historical missing wallets are not backfilled. The administrator adjustment flow can create a missing wallet. The subsequent presence migration scopes each heartbeat by student and academy. See the [M2 report](M2-REPORT.md) for live verification status.

#### Opt-in authenticated run

The authenticated browser journey passed on Project B. See the [live results and remaining observations](PROGRESS.md#project-b-authenticated-browser-checkpoint). For Cloud Chromium, trust the environment proxy CA in a temporary browser profile and retain TLS verification.

- Run `python3 -B scripts/test_project_b_sessions.py` for offline safety checks. These use an in-memory admin double.
- For the live run, build both apps with Project B public settings only, with demo mode disabled. The runner needs Node, Python Playwright and Chromium at /usr/bin/chromium. Provide a fresh temporary Project B secret through Cloud secrets as `MENTORA_PROJECT_B_ADMIN_KEY` or `mentora_m2_temporary`, with only one binding present. Never set a public variable for it.
- Bind the temporary key to the Project B hostname only. Save and publish the Cloud environment. Run `python3 -B scripts/project_b_sessions.py --check` for a read-only Auth admin and REST preflight. Proxy-backed credentials can be opaque to the process. A saved requirement alone does not supply a key.
- Run `python3 -B scripts/project_b_sessions.py --run` in the repository root. This creates two synthetic academies and two new synthetic identities. It checks real sign-in, academy selection, separate wallet histories, stale tabs, five specialist role changes, suspension, restoration and logout. It does not modify M1 identities or send invitations.
- The runner rotates passwords, bans its users, suspends their memberships and verifies cleanup, including on ordinary failure. No rows are deleted. A hard process termination can interrupt cleanup. Use the printed synthetic run tag to locate the two test identities and independently confirm bans and suspensions before revoking the temporary key. Remove the Cloud secret afterward.

## Staff safety update

The [Project B migration](../supabase/migrations/20261226000100_staff_membership_safety.sql) addresses the first finding below. The supplied Project B SQL result confirms all five signatures, authenticated execution and anonymous denial. Live signed-out calls independently returned 401 and SQLSTATE 42501 for each signature. The access review describes the earlier baseline.

- Both RPC signatures enforce the same rules. A staff change updates one active staff row in place or adds one beside family memberships. Parent, student and other academy rows keep their IDs and status. No membership is deleted. Only staff roles are valid targets. Removing staff access or converting a staff member to a student requires a separate workflow.
- Any suspended or archived membership in the target academy blocks assignment. Multiple staff rows require review. The last eligible super admin cannot be demoted. Pending invitations require a verified identity and an eligible inviter and cannot add a second staff role. A later direct assignment expires the earlier pending invitation.
- Manager sends the required guard parameter and returns 503 if the overload is absent. It reports conflicts as 409.
- The SQL Editor result verifies privileges. It does not establish function behavior or CLI migration history. Run the entire [rollback check](../supabase/checks/project-b-staff-safety.sql) in Project B to verify synthetic authenticated staff changes, linked parent access, suspension and archive protection. Expect five true values and no errors. The check rolls back synthetic records and does not send email. This is separate from live browser login testing.
- Run npm test --prefix scripts for the isolated fixture. The private replay additionally checks the real Project B baseline, including has_role and is_guardian_of before and after reassignment. The migration was applied twice in memory. No hosted accounts were changed. Historical lost memberships cannot be inferred or restored by this change.

## Manager academy selection and dashboard

Manager requires an explicit academy for multi-academy staff. A single eligible academy opens directly. Each request validates current active memberships against organisations visible through RLS. A session cookie stores the user and academy. A stale selection requires a fresh choice. A tab whose displayed academy no longer matches the selection is denied. Reload the tab before continuing. The Manager UI now sends its academy with API calls. The header cannot grant permissions.

Dashboard reads and links follow the selected staff role. The original mm_revenue_total() combines all administered academies. Manager no longer calls it. The inventory now covers 57 relations and 24 called routines. The replay separately checks the original 25th routine. No database object was removed. The dashboard sums approved amounts in cents from ID-ordered pages restricted to the selected academy. Large ledgers may need a scoped aggregate, and concurrent changes can affect a multi-page read.

Local Chromium with synthetic responses verified the chooser, teacher and super admin dashboards, and a stale tab rejection. The Student and specialist changes above supersede this checkpoint. End-to-end authenticated sessions remain open.

## Original access review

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
