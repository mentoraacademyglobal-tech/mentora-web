# M2 verification report

**Mentora Academy · User management, authentication and role permissions**

**Status — Open for two live checks.** Project B staging only. The portal code under review is [7164974](https://github.com/mentoraacademyglobal-tech/mentora-web/commit/71649747df280c96438f7928dd74d494f47f98f4) on `feature/lms-m2-user-management`. [All three GitHub Actions jobs passed](https://github.com/mentoraacademyglobal-tech/mentora-web/actions/runs/52062932969). No merge or production deployment occurred.

## Evidence by area

| Area | Result | Evidence and limits |
|---|---|---|
| Staff changes and parent access | Passed scoped checks | Project B SQL results and isolated replay covered staff assignment, parent and guardian retention, suspension, archive protection and fixture rollback. |
| Academy selection and permissions | Passed earlier live run | Both portals switched academies. Separate wallet histories and stale Student tab denial passed. Academic, finance, inventory, content and teacher roles each passed an allowed request and two denials. Manager suspension and restoration passed. |
| Student presence | Database checks passed, live browser check pending | Project B reported the academy index and correct execution privileges. The signed-out request returned HTTP 401 and SQLSTATE 42501. The isolated replay applied the migration twice and verified separate rows, updates, Manager visibility, suspension, unauthorized requests and rollback. |
| Manager logout | Local tests passed, live revocation pending | The updated server action waits for Supabase global sign-out. Six SDK tests used simulated HTTP responses. The previous browser run protected the dashboard, but its logout request was interrupted and the audit query found no matching event. |
| Account cleanup | Confirmed for the prior run | Project B SQL reported two of two users banned, four of four memberships suspended, zero sessions and zero unrevoked refresh tokens. Cleanup could have removed sessions independently of logout. |

## Current verification attempt

The Project B preflight stopped before fixture creation. Cloud revision 21 and its draft showed no temporary admin binding. No synthetic accounts were created or enabled. The signed-out smoke suite passed 14 checks. Focused reruns passed 19 Student tests, six Manager logout tests and nine runner safety tests. The isolated Project B restore and migration checks passed. These focused tests overlap the full suite.

## Remaining acceptance checks

1. With a temporary Project B credential bound only to the staging hostname, run the authenticated journey against local portal builds. Verify HTTP 200 for a heartbeat in each selected academy and HTTP 403 from the stale tab.
2. Log out of Manager, verify the dashboard returns to login and confirm Supabase refuses renewal of the original synthetic session **before** administrative cleanup. A generic network or authorization error is insufficient. Existing access tokens can remain valid until expiry.
3. Rotate synthetic passwords, ban both users, suspend their four memberships and independently read back their state. Then revoke the temporary key and remove its Cloud binding.

This report covers the tested M2 flows. Password recovery, separate end-to-end parent journeys and exhaustive permission coverage remain outside this verification run.
