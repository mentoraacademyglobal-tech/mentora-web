# M1 authenticated checks on Project B

The local production builds used Project B only. Two Student processes and one Manager process used the public app settings. The separate test harness received HTTP 200 on an admin read. It used the temporary key for synthetic setup, evidence and cleanup. Application requests ran under the test users' sessions.

## Access and account cleanup

Both synthetic accounts began banned with suspended memberships. After temporary activation, both signed in and out through Chromium. The Manager dashboard and Student dashboard, messages and profile rendered with JavaScript enabled. The class announcement appeared. No uncaught browser errors or horizontal overflow appeared at the tested 1440 and 390 pixel widths.

| Test | Observed result |
|---|---|
| Student and parent | Manager access denied with 403. Parent portal access RPC allowed. |
| Admin and super admin | Courses returned 200 for both. |
| Academic admin and finance admin | Exams and invoices returned 200 and 403 respectively for academic admin. The responses reversed for finance admin. |
| Inventory and content managers | Products and resources returned 200 and 403 respectively for inventory. The responses reversed for content. |
| Teacher | Courses returned 200 and invoices returned 403. |
| Suspended and archived memberships | Student dashboard redirected to /account-access with 307. Manager dashboard API returned 403. Reactivation restored access. |
| Two synthetic academies | Each identity could see only its own test board. |

Cleanup restored the original admin and student roles, rotated temporary passwords, suspended both memberships and banned both accounts. An independent read confirmed both bans and suspensions. No email was sent. Synthetic fixtures remain in Project B, including enrollment, activity, exams, attempts, announcement, private uploads and a second academy with a test board. No records were deleted. Retire the temporary admin key in Supabase and remove its cloud secret.

## Learning and assessment

- Before enrollment, exam start and recording progress returned 403. After enrollment the class was visible.
- Starting twice resumed the same attempt. The public payload omitted private grading keys. A changed-answer retry preserved the original 2/2 result and a single submitted row.
- Editing a fixture answer during a fresh attempt left the resumed payload stable. Grading used the original answer. The fixture answer was restored.
- Separate one-minute exams accepted submission after 68 seconds with HTTP 200 and score 2, and rejected it after 98 seconds with 403 and no submission timestamp. These observations are consistent with 30 seconds of grace. The exact cutoff remains unmeasured.

## Recording fix in 9057ed4

The Student progress route returned 500 after the three-argument save_recording_progress function had already recorded completion. The Student session could not see the audit row through its direct query. The route now relies on the function for progress and completion audit writes. Regression tests cover RPC errors and prevent redundant activity queries. Any future target must provide the same RPC behavior.

After rebuilding, initial progress, two simultaneous completion requests through separate servers and a replay all returned 204 on a fresh recording. There was exactly one completion event. Completion time stayed fixed and playback moved to 19 seconds.

## Private files and limits

- Receipt and Manager resource uploads returned 200. Downloaded bytes matched the fixtures. The Student material route redirected with 302 to a signed URL.
- Suspension blocked fresh links with 403. An issued link still returned 200 during suspension and returned 400 when checked after about 67 seconds. Reactivation allowed a fresh link. Account suspension leaves a short window of access for existing link holders.
- Files one byte above the Student 5 MiB and Manager 10 MiB limits returned 400. Oversized multipart requests returned 413. Unsupported text and invalid file signatures returned 400.
- Two Student processes shared the first 12 attempts. Attempt 13 returned 429. The Manager identity remained independent. After 60 seconds the Student request reached signature validation again.

## Scope

These checks supplement the 165 checks in [TESTING.md](TESTING.md). Sampling role permissions and organization isolation does not verify every policy, a complete parent or teacher journey, or billing. See [PROGRESS.md](PROGRESS.md) for remaining recovery and release gates. No schema changes, production deployment or Project A access occurred during this rehearsal.
