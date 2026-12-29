# M5 commerce in progress

The [audit and first checkpoint](M5-COMMERCE.md) covers payments, orders, inventory, entitlements and reporting. Project B passed both M5 migrations and fixture rollback. Manager now reports five payment sources. Student store and checkout use a read-only video catalog separate from playback. Next address duplicate receipts, checkout retries, stock reservation and physical returns. Signed-in browser testing remains open.

## M4 staging checks complete

The [final M4 report](M4-Final.md) records five passing rebuilt browser journeys, 22 accessibility scans, the hosted security audit and cleanup. All 48 identified M4 synthetic accounts were banned and all 96 memberships suspended. No test sessions or active refresh tokens remained. This checkpoint covers Project B only.

## M4 discussion moderation and notifications

Project B passed the discussion migration, live moderation and notification tests and messaging regression checks. Independent checks confirmed five banned accounts, ten suspended memberships, zero sessions and zero active refresh tokens across the two runs. The [M4 report](M4-LEARNING.md) covers role restrictions, notification behavior and test evidence.

## M4 announcements and private messages

The [M4 report](M4-LEARNING.md) records the live Project B announcement checks, four verified bans and eight suspended memberships across two runs. Both portal builds and all local checks passed. The communications migration passed all six checks in Project B. The authenticated inbox rerun passed after tightening the browser test. Across the two additional messaging runs, all six synthetic accounts were banned and all twelve memberships suspended with no sessions or active refresh tokens left. The owner requested that the temporary key stay configured. Work is confined to the feature branch.

## M4 family progress

The owner confirmed revocation of the previous recording test key. Cloud and runtime removal were verified before the family checks. The [M4 report](M4-LEARNING.md) covers the new family page and academy-specific guardian policies. Local database and browser checks passed along with 158 Student tests, 19 script tests and 36 signed-out checks. All five Project B SQL flags matched. Both guardian functions denied anonymous access. The expanded checks passed 38 signed-out and 17 offline runner tests. The authenticated Project B parent journey passed, including two-academy isolation, suspension, link revocation and logout. Independent reads confirmed three banned test accounts and six suspended memberships. The owner requested that the Project B key remain configured for continued testing.

## M4 recording delivery and progress

Cloud cleanup verified after owner-confirmed key revocation. The [M4 report](M4-LEARNING.md) covers the recording library, playback, saved progress and access checks. The Project B migration passed twice in isolation. All five owner-supplied Project B SQL flags matched. The hosted helper denied anonymous execution. All 35 signed-out checks and 15 offline runner checks passed. Authenticated recording tests passed against Project B with a simulated external player. The audit recorded three views and one completion. Independent cleanup checks confirmed both synthetic accounts banned and all four memberships suspended. Credential cleanup is recorded above.

## M4 live coursework verification

Both authenticated Project B runs passed, including feedback preservation on final grading, access controls, audit counts and logout. Independent checks confirmed four banned synthetic accounts and eight suspended memberships. See the [M4 report](M4-LEARNING.md). Credential cleanup is recorded above.

## M4 Project B SQL verification

All five supplied coursework flags matched the migration and the isolated replay passed twice. All 30 signed-out checks and 13 offline runner tests passed. The [M4 report](M4-LEARNING.md) describes the live authenticated runner. The initial preflight stopped before provisioning because the temporary Project B binding was absent.

## Coursework submissions and teacher feedback

The [M4 report](M4-LEARNING.md) covers versioned text submissions, return for revision, final grading and feedback. The migration passed twice in isolation and ten concurrent marking and resubmission tests passed. Both portal builds, lint and types passed with 152 Manager tests, 145 Student tests, 28 signed-out checks and mobile and desktop component journeys. The subsequent checkpoint covers Project B SQL verification.

## Initial coursework publication

The [M4 checkpoint](M4-LEARNING.md) connects published coursework to Student Assessments and class pages. Student lint, type checking, build, 134 tests, 24 signed-out checks, isolated database replay and synthetic browser checks passed. Hosted authenticated coursework testing and submissions remain open. M3 closed at [a363bd9](https://github.com/mentoraacademyglobal-tech/mentora-web/actions/runs/52229507956).

# M3 academic management

## M3 staging sign-off

The [M3 report](M3-ACADEMICS.md) records the paginated class picker, linked class labels, the 526-class browser test, and 160 competing submissions over eight isolated PostgreSQL connections. The Project B authenticated run passed again and verified two account bans and four suspended memberships. Manager build, lint, types, 139 Manager tests, 19 script tests, 11 offline runner tests and the isolated restore passed. The owner confirmed Supabase revocation. The Cloud draft, published instance and runtime are clear of the temporary admin binding. The admin preflight stopped before connecting. No merge or production release.

## M3 live authenticated checks passed

The [M3 report](M3-ACADEMICS.md) covers successful Project B Manager and Student workflows, concurrent booking rejection, enrolment changes, attendance corrections, permissions, academy separation and logout. A browser certificate issue interrupted the first run. Both runs were cleaned up and independently checked for four bans and eight suspended memberships. The runner now accepts the temporary M3 binding and checks browser TLS before provisioning. All 11 offline tests passed. Key revocation and Cloud removal remain pending.

## Authenticated testing preparation

The supplied Project B reporting results match all four migration checks. Isolated replay passed twice, all 22 signed-out checks passed and 11 offline runner tests passed. The [M3 report](M3-ACADEMICS.md) describes the new authenticated test mode. The temporary admin key was absent from the active Cloud environment, so the live journey is pending and no accounts were activated.

## Attendance reporting

All four supplied timetable and attendance results matched the Project B SQL checks. The [M3 report](M3-ACADEMICS.md) covers the new scoped register history, filters and rate assumptions. The reporting migration passed twice in isolation. Manager build, types, lint, 130 Manager tests, 19 script tests, 20 signed-out smoke checks and synthetic browser checks passed. Hosted report migration, live authenticated verification and concurrent scheduling remain pending. No hosted database writes this session.

## Timetable conflicts and attendance

All four Project B class results matched the SQL checks. The [M3 report](M3-ACADEMICS.md) describes the Manager register, schedule guards and remaining work. The new migration passed twice in the isolated Project B replay. Local Manager checks, 120 Manager tests, 19 script tests, 19 signed-out checks and synthetic browser checks passed. Hosted SQL application, authenticated portal verification and concurrent scheduling checks remain pending. No hosted database writes this session.

## Class integrity and enrolment review

All four supplied Project B enrolment results matched the migration. Isolated replay reproduced approval, refund, invite and rollback behavior. The [M3 report](M3-ACADEMICS.md) covers class and syllabus checks, explicit teacher access and the Class Workspace fix for implicit reactivation. Manager lint, build, types, 113 tests, 18 signed-out checks and local synthetic browser checks passed. The new class migration passed twice in isolation and awaits Project B application. No hosted writes in this session.

## Database enrolment safeguards

The [M3 checkpoint](M3-ACADEMICS.md) documents the migration, payment and invitation behavior, portal conflict messages and staging handoff. The isolated Project B replay and CI database fixture each passed two applications with synthetic rollback. Both portal builds and lint passed alongside 107 Manager, 127 Student, 19 script and 18 signed-out smoke tests. Hosted migration and authenticated verification remain pending. No Project B SQL connection was available.

## Manual enrolment safeguards

On `feature/lms-m3-academic-management`, shared Manager enrolment checks prevent silent reactivation and reject ineligible students and classes. Manager lint, type checks, build, 105 tests, 18 signed-out smoke checks and the isolated Project B replay passed. The [M3 checkpoint](M3-ACADEMICS.md) records scope, limitations and follow-up work. No hosted writes.

## M2 cleanup

Cloud revision 23 matches the latest publication. Both the draft and runtime have zero admin bindings and the preflight confirmed that no temporary key is available. The owner reported revocation in Supabase. The removed key was unavailable for independent retesting. The preceding run verified two bans and four suspended memberships.

# M2 staging verification passed

## Final live verification

The [M2 report](M2-REPORT.md) records the completed Project B checks on Cloud revision 22. Both academy heartbeats succeeded, stale access was denied and Manager refresh was rejected before cleanup. Independent reads confirmed two timestamped presence rows, two banned accounts and four suspended memberships. See the cleanup entry above for the subsequent removal.

## Earlier checkpoints

## Hosted presence migration and previous session cleanup

The supplied Project B results confirm the academy index, authenticated execution and anonymous denial. An independent signed-out heartbeat returned HTTP 401 with SQLSTATE 42501. Both previous synthetic users were banned and all four memberships suspended, with zero remaining sessions and zero unrevoked refresh tokens. The audit query found no Manager logout event since the last sign-in. These results cover the run before the server-side logout change. Verify authenticated heartbeats and Manager refresh rejection before cleanup in a fresh run. No admin binding was available and no accounts were enabled.

## Presence and Manager logout follow-up

Cloud revision 21 has zero runtime secrets. Both admin variable names are absent. The owner reported key revocation. The old value is unavailable for an independent revocation check. No accounts were enabled. The earlier bans and four suspensions were confirmed before removal.

The Student heartbeat now requires the rendered academy to match the active selection. The [Project B migration](../supabase/migrations/20261226000300_academy_presence.sql) derives identity and time in the database and scopes presence by academy and student. It passed twice on the isolated Project B replay including manager visibility, suspension, unauthorized calls and synthetic rollback. Hosted application is pending. Run the complete migration in Project B only and expect three true fields.

Manager logout now waits for server-side global sign-out before navigating. Rejections permit retry. Tests used the installed Supabase SDK and simulated HTTP responses. The [read-only cleanup check](../supabase/checks/project-b-m2-cleanup.sql) inspects prior synthetic bans, memberships, sessions, refresh tokens and a Manager logout audit event. Audit entries may be unavailable or expired. A missing session after cleanup alone cannot establish logout behavior. The live runner now requires both academy heartbeats, stale-tab denial and rejected Manager refresh before disabling accounts. Fresh authenticated verification remains pending. Existing access JWTs can remain valid until expiry.

Both builds and lint passed. Tests passed for Student (125), Manager (95), scripts (18), runner (9) and signed-out smoke checks (14).

## Project B authenticated browser checkpoint

Cloud revision 20 passed Auth admin and REST checks. Both local builds used Project B. The Student chooser previously returned to the chooser after saving a selection. A fresh dashboard navigation after the server action fixed it. Chromium used the Cloud proxy CA in an isolated profile. The runner accepts either temporary binding name and removes both before launching children.

The live journey passed sign-in, both academy switches, separate points and coins histories, stale-tab denial, five specialist permission pairs and admin denials, suspension and restoration, and dashboard rejection after both logouts. Retries reused the same two synthetic identities after checking their run metadata and existing suspensions. The final independent Auth and REST reads confirmed both accounts banned and all four memberships suspended. Passwords were rotated. No records were deleted.

Follow-up remains for Student presence (HTTP 503). The baseline grants manager writes and has a student-only unique key. Review academy isolation before changing these policies. Manager returned to login and denied dashboard access, but Chromium reported an aborted logout request, so server-side session revocation was not separately demonstrated. Revoke the temporary Project B key and remove the Cloud binding.

## Replacement key check

Cloud revision 19 reported the Project B admin binding ready. Project B accepted the publishable key but rejected the replacement credential on Auth admin and REST with HTTP 401 (unregistered API key). Seven offline safety tests passed. Live browser checks and independent inspection of prior account status remain blocked. This attempt created or enabled no accounts. Compare the same read-only preflight from a trusted terminal outside Cloud before rotating again.

## Published binding and Project B admin check

Cloud reported the temporary binding ready on the Project B hostname. The publishable key worked, but the Auth admin endpoint and REST returned HTTP 401 with “Unregistered API key.” The SDK reproduced the rejection. The runner stopped before creating or enabling any fixtures. No account cleanup was needed for this attempt. Seven offline runner checks, 14 signed-out smoke checks and the isolated replay passed. The next step is to correct the existing secret value and rerun the read-only check before starting live sessions.

## Auth admin readiness

Added a read-only Project B admin preflight that works with proxy-backed secrets. Six offline runner tests, 14 signed-out checks and the isolated replay passed. Cloud reported no saved admin binding in the mentora-web draft and no admin credential in the running instance. The preflight stopped before any hosted fixture setup. The next step is to supply the Project B-only binding, publish and run the [live checks](M2-AUDIT.md#opt-in-authenticated-run).

## Project B wallet and academy verification

The supplied hosted SQL results match both checks. The private replay reproduced the two wallet keys, direct write restrictions, academy isolation and suspension behavior for five specialist role samples. All 14 signed-out smoke checks passed. Chromium confirmed that both academy choosers redirect signed-out sessions to login.

The [authenticated runner and safety checks](M2-AUDIT.md#opt-in-authenticated-run) are ready for a fresh Project B temporary secret. Four offline lifecycle tests passed. There was no admin key, hosted account activation or live M2 browser login in this checkpoint. Earlier staging task lists below are historical.

## Student academy and specialist checkpoint

The supplied Project B staff rollback result matched all five expected values. The [audit](M2-AUDIT.md#student-academies-and-specialist-access) explains its evidence limits and the new rollback checks. Added Student academy selection, scoped API access, specialist student views and tighter payment and reward permissions. Both portals passed lint, type checks and builds. Local tests passed for 120 Student, 89 Manager, 18 script and 14 smoke cases. Local Chromium with synthetic responses confirmed separate academy settings and rejection of a stale tab. The private replay verified five specialist roles, academy isolation, repeated wallet migration and unchanged pre-existing wallet and transaction rows.

Pending in hosted Project B are the academy wallet migration, the academy and specialist SQL check, and live authenticated browser verification. No production action or main merge.

## Project B verification and Manager academy selection

The user supplied successful Project B grants for all five staff signatures. Live signed-out attempts were denied for each. The isolated restore passed parent, guardian, role-change and suspension checks, including the [rollback-only SQL](../supabase/checks/project-b-staff-safety.sql). Hosted authenticated behavior still needs verification.

Manager now requires an academy choice for multiple memberships, rejects stale tab requests and scopes financial metrics to the selected academy and role. Local checks passed for 81 Manager, 106 Student, 18 script and 14 smoke tests. See the [audit](M2-AUDIT.md) for the browser fixture and next steps.

## Previous staff assignment checkpoint

The [staff safety update](M2-AUDIT.md#staff-safety-update) covers direct changes, verified assignments and pending invitations. All 68 Manager tests and 18 contract tests passed, along with Manager lint, typecheck, build and the private Project B replay. Hosted application was subsequently reported above. Cloud database access is limited to a publishable key.

## Initial audit

The [M2 audit](M2-AUDIT.md) records the first changes on `feature/lms-m2-user-management` from M1 commit `67f2c81`. The Manager login, page guards, directories and invitation changes passed 63 Manager tests and nine signed-out smoke checks. The isolated Project B restore passed the new staff invitation checks. Next, protect existing memberships during role assignment and verify access across academies and live synthetic sessions. No hosted changes or production deployment.

# M1 recovery handover

Branch feature/lms-m1-recovery starts at 4ffa11cd00b99e037c54fea9f9406c8bc8873420. Use git rev-parse HEAD for the backup commit and git diff --name-status 4ffa11c HEAD for its file manifest.

## M1 status

See [M1 completion and outstanding work](M1-COMPLETION.md) and the [audit](AUDIT.md). The earlier entries below are chronological. Their pending items are superseded by later evidence.

## Recovery evidence

GitHub advertised only main. Local refs, reflog, stash, object checks and workspace search found none of f32ec4d, b1a68c6, 61b3093, 623ac29 or 5b22144. Their uncommitted follow-up work and schema exports were unavailable. Only the recording migration survived. There was no previous docs tree, scripts package, workflow, staging, checks or proposals directory. Remote unadvertised objects and the previous machine remain unknown. The current work is reconstructed.

## Changes and results

- e8700c8 introduced request-time Student sessions, active role filtering, Manager error redaction and specialist tests.
- 2595a97 integrated mm_take_upload_slot with local limits, streamed size checks and existing signature validation.
- 98c1bff and ee5fe0c added metadata queries and PGlite checks. The synthetic restore preserved rows and enforced the recording index.
- 1d68e1f added mocked upload and account access tests. 20d43d5 added CI.
- Both app installations, type checks and tests passed again from a clean archive. Both lint runs and Manager timezone runs passed. See TESTING.md for counts and build results.
- Both production builds passed with the Project B URL and publishable key present, demo mode off. Both local /login pages returned 200. Signed-out Student dashboard, messages and profile returned 307. Manager dashboard streamed a Next.js redirect to /login.
- 153 local tests passed including 12 PGlite tests. The new migration report was tested in a read-only transaction with synthetic history. Both lint and type checks, inventory comparison and Manager timezone runs passed.

- Network rule active. The published runtime reached Project B. Auth settings and Storage returned HTTP 200. The signed-out mm_portal_access call returned HTTP 401 and SQLSTATE 42501. The private bucket was absent from the anonymous list. All nine additional checks in 755e8ba passed, including six local portal checks. No hosted history or authenticated workflow is inferred from these results.

- The owner supplied Project B history results for all four expected migrations. Versions are recorded in SCHEMA-REVIEW.md. The local regression test also checks for a changed version.

- Matched owner-supplied Project B metadata against the recording migration, bucket constraints and all six reported function signatures. See SCHEMA-REVIEW.md. No grant changes required for these calls.
- Added ten Student route cases and fixed incomplete grade handling, exam diagnostic redaction and PostgreSQL playback integer validation. The filter requires numeric score and total as defined by ExamRunner. The live rehearsal confirmed numeric grading.

- Reconciled the supplied 48-relation inventory. Fixed the one stale Student reference, added explicit Manager write checks for invite creation and revocation, and tested both paths with simulated database calls. No schema or hosted data changes were made. The updated inventory includes ten additional Manager registry tables and nine invitation column checks. The original 25 routine names are unchanged.

- Updated Project B inventory confirmed from the owner-supplied SQL output. All 57 relation names and nine invite_codes columns exist. Each of the 25 function names has an authenticated executable overload. The regenerated SQL matches the checked-in inventory exactly.
- Commit bfad6f3 adds 12 simulated access and quota tests. Both builds and all 162 checks passed, including three signed-out Project B API checks. That run used only the publishable key. The previous synthetic accounts were reported disabled and their memberships suspended. No account changes were made.

## Authenticated rehearsal

[Project B results and cleanup](M1-LIVE.md) cover both portals, role changes, organization isolation, exams, recordings, private files and cross-process quotas. The temporary admin key worked. Both synthetic accounts are banned again and both memberships are suspended. Retire the temporary key and remove the cloud secret. Existing signed links can work until expiry.

Commit 9057ed4 fixes a 500 after recording completion. Both builds passed and 156 local tests plus nine smoke checks passed. The backup includes the exact HEAD, change manifest and patch. No push occurred because production deployment rules remain unverified.

## Outstanding release gates

1. Compare the recovered definitions with any subsequent hosted changes. The four scripts and API column model passed isolated replay.
2. Review the existing signed-link exposure window and review the recovered 30-second exam grace rule.
3. Confirm hosted restore capability and complete a disposable full rehearsal.
4. Keep production on hold. Both sites were reviewed and the feature branch backup was verified. Review protection for main before any future release.
5. Review M1 evidence before starting M2. No merge, production access or deployment occurred.

## M1 recovery follow-up

The [offline recovery rehearsal](BACKUP-RESTORE.md) passed with the Project B API model, 20 synthetic rows, 13 internal foreign keys, one private PNG and four owner-supplied migration entries. The scripts suite also passed. Full hosted schema recovery and provider retention remain open. The supplied Project B admin key still worked during extraction. Both test accounts stayed disabled.

GitHub reported push permission. Only main at 4ffa11c was advertised, with no branch protection reported. There were no repository workflows on main, rulesets, environments or deployment records returned. The proposed checks.yml runs read-only CI. A dry run proposed creating feature/lms-m1-recovery. Repository webhook inspection returned HTTP 403. Neither Netlify configuration specifies the production branch and hosted site settings were unavailable. No push occurred. Verify both sites' production branches, build hooks and external push integrations before pushing. The downloadable archive includes a separate offline sample, source ZIP, bundle, patch, manifest and checksums.

## M1 pooler follow-up

The Project B dashboard screenshot reports that the Free plan excludes scheduled backups. The supplied SQL result shows PostgreSQL 17.12 and no mentora_backup_reader role. The current Cloud version matches the published version and allows the Project B API and session pooler hosts. Auth settings returned HTTP 200. Direct DNS failed for the pooler. The configured proxy accepted CONNECT on 5432 then closed the PostgreSQL SSL request before authentication. No login or role creation was attempted.

Run [the recovery metadata check](../supabase/checks/project-b-recovery.sql) in Project B SQL Editor. It reports retained statement counts, byte counts and SHA-256 over the UTF-8 PostgreSQL JSONB array representation. Keep actual bodies private. A positive count cannot establish complete DDL or successful replay. A protected schema export and isolated replay remain necessary. GitHub still advertised only main and webhook inspection returned 403. No push or deployment.

All 16 local database and quota tests passed, including the new recovery metadata test. The hosted query remains pending.

## M1 migration retention confirmed

The owner returned four SQL present results with exact names and versions, one statement each and 323489 bytes in total. The export and offline verifier are documented in BACKUP-RESTORE.md. Actual script bytes, full replay and current schema comparison are still pending. The sample restore passed again with 20 rows, 13 internal foreign keys and the 68-byte PNG. All 17 scripts tests passed, including the synthetic export round trip and rejection of corruption, missing and duplicate chunks. Chromium blocked direct file navigation in Cloud. A localhost test with networking disabled after loading verified mismatch rejection and four exact downloads using synthetic fingerprints. No hosted changes, branch push or deployment.

## M1 isolated replay completed

[Recovery report](M1-REPLAY.md) records four verified Project B SQL scripts, 323,489 bytes, the sample import order correction, dump and reload, schema and policy checks, role decisions, grading, recording and quota tests. This supersedes earlier pending script recovery notes. Raw SQL and the CSV are packaged privately outside Git. No hosted connections, push or deployment were used. GitHub and full service recovery gates remain open.

## M1 closeout

The owner confirmed one Netlify screenshot per portal. Both deploy only main, enable PR previews and show no build hooks. The repository webhook list was empty. Netlify and Codex were the two listed GitHub Apps. The 17e5753 backup was independently cloned and verified. On the initial CI run both portals exited at the build settings guard. Commit 2d00ea6 separated compilation from live staging verification. All three jobs passed in run 51963708290 with offline portal builds. Project B builds, 158 local tests, nine smoke checks and isolated replay passed in Cloud. Both temporary accounts remained disabled. See the final report for outstanding operational actions.

## M1 credential cleanup and staging CI verification

The owner reported revoking the temporary Project B key. The Cloud draft, active configuration and runtime no longer contain its admin variable. The running environment matches the latest published version. The owner also added the GitHub Actions publishable variable. Direct variable inspection remains restricted. For this commit, check that both portal jobs pass **Verify Project B settings and build** and skip **Compile without staging access**. A green offline build alone is insufficient.
