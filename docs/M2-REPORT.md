# M2 verification report

**Mentora Academy · User management, authentication and role permissions**

**Passed · Project B staging** — Both outstanding live checks passed on 27 December 2026 UTC. The Student and Manager portals ran locally in Chromium against hosted Project B. No production deployment, main merge or Project A access occurred.

## Live acceptance results

| Check | Result | Evidence |
|---|---|---|
| Student presence | Passed | Heartbeats returned HTTP 200 in both selected academies. A stale tab returned 403. A separate database read found exactly two timestamped records, one per academy. |
| Manager logout | Passed | The protected dashboard redirected to login. Supabase rejected renewal of the original Manager session **before** administrative cleanup. The test required a missing session or refresh token response. |
| Academy isolation | Passed | Both portals switched academies. The second Student academy had no transactions from the first. A stale settings request returned 403. |
| Staff permissions | Passed | Academic, finance, inventory and content specialists and a teacher each passed an allowed request, a restricted module denial and an admin denial. Suspension blocked the Manager dashboard. Explicit restoration restored access. |
| Account cleanup | Passed | Student logout also protected the dashboard. The runner rotated both synthetic passwords, banned both users and suspended four memberships. Independent Auth and database reads confirmed both bans and all four suspensions. |

## Supporting evidence and scope

Project B SQL results and isolated replay covered staff assignment, parent and guardian retention, suspension, archive protection, wallet separation and rollback. The anonymous heartbeat returned HTTP 401 and SQLSTATE 42501. Both builds and lint passed. The prior suite passed 125 Student, 95 Manager, 18 contract, 9 runner and 14 signed-out checks.

The renewal test verifies the original Manager session. Existing access tokens can remain valid until expiry. The earlier SQL counts of zero sessions and zero unrevoked refresh tokens apply only to the previous run. Password recovery, a separate parent browser journey and exhaustive permission coverage were outside this run.

## Traceability and handoff

Cloud revision 22 · Synthetic run `m2-92a184d2d2d25b8f` · Branch `feature/lms-m2-user-management` · [Portal code 7164974](https://github.com/mentoraacademyglobal-tech/mentora-web/commit/71649747df280c96438f7928dd74d494f47f98f4) · [Three CI jobs passed](https://github.com/mentoraacademyglobal-tech/mentora-web/actions/runs/52062932969)

**Cleanup update** — The owner reported revoking the temporary Project B key. Cloud revision 23 and the draft have no admin binding. The preflight confirmed the key was unavailable. The previous live run verified that both synthetic accounts were disabled.
