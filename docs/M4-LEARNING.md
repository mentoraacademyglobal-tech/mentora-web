# M4 · Learning delivery and assessments

See the [final staging report](M4-Final.md) for the completed accessibility review, live regression checks and security audit. Earlier entries document the status at each checkpoint.

Started from the [M3 staging sign-off](M3-ACADEMICS.md) at `a363bd9`. The delivery plan places learning delivery and assessments next. This first increment connects Manager coursework publication to Student reading.

## Findings and implementation

Manager already writes coursework to `mm_assessments`. The Student Assessments page read the separate online exam and attempt tables only. The new Coursework section displays published assignments in Assessments and on each enrolled class page. Existing exams and attempts retain their original paths.

- Assessments includes academy-wide work and the learner's active classes. Class pages show only work for that class.
- The selected academy and the learner's own active enrolment constrain the database query. A second check on returned rows protects users with additional staff roles. Paused enrolments do not qualify.
- Upcoming and undated work appears first. Past deadlines are in a separate view. Each page contains up to ten assignments. Dates use the academy time zone. An absent time zone defaults to Asia/Colombo, and an invalid one uses UTC.
- Instructions expand in place. Marks shown are the available marks. A past deadline describes timing only and makes no claim about submission status.

## Initial publication checks

Student lint, types, build and 134 tests passed. The isolated Project B replay verified admin publication, draft and archive visibility, suspended membership, paused enrolment, academy isolation and fixture rollback. The generated database inventory is unchanged. All 24 signed-out checks passed, including the Student assessments redirect and denial of anonymous coursework reads. Local Chromium checks at 390 and 1366 pixels used synthetic records to test instructions, time conversion, deadline links and horizontal fit.

The initial publication checks wrote no hosted data. The initial read-only increment required no migration. The owner confirmed the previous temporary key was revoked and no admin binding was present. The live checks below followed this initial checkpoint.

## Submissions and marking

The [Project B migration](../supabase/migrations/20261228000100_coursework.sql) adds private versioned coursework and an authenticated database function. The owner supplied all five success flags from the Project B run, covering submissions, resubmissions, marking and feedback, access controls and rollback. The migration commits the schema and rolls back its synthetic fixtures. No existing assignments are rewritten.

### Student

Open Assessments or an enrolled class, then **My work and feedback**. Enter an answer of up to 12,000 characters. Only submitted versions are stored. Changing the answer and resubmitting creates a new version. The previous answers and revision requests stay visible in the learner's history. Identical retries do not duplicate a version. A deadline closes submissions at the server timestamp. Undated assignments remain open until final marking or withdrawal. Only published work is accessible. Paused enrolments lose class access.

### Manager

Open Assessments → **Mark work** for a published assignment. The queue shows each learner's latest submission. Assigned teachers can review their classes. Admins, super admins and academic admins can also review academy-wide work. A reviewer cannot grade their own response. Feedback is required and limited to 4,000 characters.

- **Return for revision** shares feedback without a score before the deadline. It does not extend the deadline.
- **Publish final review** requires a whole-number score from zero through the available marks. Assignments with zero or unspecified marks are feedback only. Publication is immediate and final. Earlier requests for revision are preserved.
- Reload after a stale-version warning. A final mark on an older response cannot overwrite a resubmission. Changing the class or total marks is blocked once answers exist.

The policy choices above are initial implementation defaults. This increment supports text answers. File submissions, draft autosave, late exceptions, grade appeals and guardian reporting are outside this increment.

### Verification and remaining work

- Manager passed 152 tests and Student passed 145. Both portals passed lint, type checking and builds. All 28 signed-out checks passed.
- The private Project B replay applied the new migration twice. Tests covered student ownership, peer isolation, teacher assignment, suspension, wrong academy, late work, stale submissions, score bounds, retries, privacy, audit counts and rollback.
- Ten simultaneous marking and resubmission races on separate PostgreSQL 17.12 connections each accepted one write. Each result preserved the correct answer and grade.
- Local Chromium at 390 and 1366 pixels exercised both components with a test adapter to the isolated database. The learner submitted, received a revision request, resubmitted, received 8/10 with final feedback and could no longer edit. The adapter bypassed hosted sign-in. Route tests separately checked permissions and input validation.
- The hosted migration result matches the expected SQL output. The success marker is set after the synthetic fixture rollback checks. The schema changes persist. The isolated replay reproduced all five flags twice.
- All 30 signed-out checks passed, including explicit Project B permission denials for the coursework function and private version table. The browser reached Project B Auth and both local login pages. Repeating the isolated browser and concurrency checks passed.

## Live authenticated checks

The opt-in runner now supports `python3 -B scripts/project_b_sessions.py --m4`. It uses local builds connected to Project B, two isolated academies and new student and staff identities. The runner checks draft visibility, class publication, submission retries, paused enrolment denial, teacher assignment, return and resubmission, stale edits, invalid scores, final feedback and audit counts. It also checks suspension, academy switching and logout. Its cleanup rotates credentials, bans both accounts and suspends all four memberships. Confirm the cleanup result even if a check fails.

Two live Chromium runs passed against Project B Auth and the hosted database using local portals. The first run (`m4-b68dd35698045fd9`) verified two answers, the revision request and a final 8/10 with feedback. The second (`m4-b00867aec9ad47e3`) used freshly rebuilt portals and added a second return before grading the same version. Both portals retained that request. The learner could see all three messages and could no longer edit. The audit contained exactly two submissions, two returns and one mark despite retries. Both runs denied finance, unassigned teacher, suspended and wrong-academy access. Both logouts passed and Project B rejected Manager session renewal before cleanup. All 13 offline runner tests passed.

Independent Auth and membership reads after cleanup confirmed four banned accounts and eight suspended memberships across the two runs. The live synthetic records remain isolated for audit. Only the SQL test fixtures rolled back. Credential cleanup is covered in the following checkpoint. This checkpoint covers coursework only. No production changes were made.

## Learner progress and recording delivery

The owner confirmed Supabase key revocation. Cloud reported the current published configuration and no temporary admin binding. Runtime checks found only Project B public settings and the admin preflight stopped before provisioning. The previous live run independently verified four bans and eight suspended memberships. No accounts were restored for this increment.

The recording library offers the most recent unfinished lesson, counts in progress and completed lessons, and displays saved positions. Class pages use the same completion flag. Paged reads include individual passes and check current enrolment, revocation and expiry. A failed progress read shows a retry message. The player serializes saves, retries failed saves on request, saves during navigation and restarts at the beginning after reaching the end. The viewer label and custom playback buttons sit outside the embedded video.

The [Project B migration](../supabase/migrations/20261228000200_recording_delivery.sql) authorizes source delivery and progress writes. It checks publication, matching academy, source availability, active membership and enrolment or a valid pass. Staff previews remain available while staff rights alone cannot create learner progress. Successful learner source requests record a view in the same transaction. The completion event remains unique after retries and rewinds. A view means a source was delivered. Completion follows the existing player rule of reaching 90% or the end and is self-reported. Neither event proves time spent watching. Unlisted YouTube links can be shared once disclosed.

### Verification

- Student passed 152 tests, lint, type checks and build. All 19 script tests and the inventory comparison passed.
- The isolated Project B replay passed twice including draft, missing source, private source, enrolment, pass expiry and revocation, peer isolation, dual roles, suspension, sticky completion, audit counts, grants and fixture rollback.
- Local Chromium with simulated player and network responses passed at 390 and 1366 pixels. Checks covered resume, failed save retry, completion, rewind, playback end, unmount and horizontal fit.
- All 34 signed-out checks passed against Project B and local portals, including anonymous denials for both recording functions and routes. These checks ran against the existing hosted schema.

### Project B recording SQL verification

The owner supplied five true flags for recording delivery, sticky progress, entitlement scope, activity logging and fixture rollback. The supplied output matches the migration and the isolated replay reproduced it twice. The SQL checks require three authorized views, one completion and no remaining test users, academy, progress or activity. The hosted API recognized the new helper and denied anonymous execution with SQLSTATE `42501`.

All 35 signed-out checks and 15 offline runner tests passed. The recording test player passed local Chromium checks at 390 and 1366 pixels with simulated network responses. The initial preflight stopped before creating identities. Project B accepted the republished temporary binding for the run below.

The live runner uses Project B Auth and data with local Manager and Student builds. Only the external player is simulated. It checks publication, saved position, completion after rewind, paused enrolment, expired and revoked passes, cross-academy denial, audit counts and logout. It bans both new users and suspends all four memberships on exit, including after a failed check. Verify cleanup after each run. External video streaming remains outside this Project B test.

### Authenticated recording results

Run `m4-1ef81bdf54c263d3` passed with `python3 -B scripts/project_b_sessions.py --recordings`. Manager created a draft and published it after the learner was denied access. The learner resumed at 12 seconds and reached 95 seconds of a simulated 100-second video. Retrying completion and rewinding to 15 seconds preserved the completed status. Project B recorded exactly three authorized source requests and one completion.

A paused enrolment blocked playback and progress. An expired pass failed, a valid pass restored access and a revoked pass blocked access again. The final saved position was 22 seconds with completion retained. Both stale and current academy headers failed to access the first academy after a switch.

Both users logged out and Manager refresh was rejected before cleanup. The runner rotated passwords, banned both synthetic users and suspended their four memberships. Independent Project B reads confirmed both bans and all four suspensions. Synthetic records remain isolated for audit. The owner confirmed revocation. The running environment matched the published configuration, with no Cloud secrets. Admin preflight stopped before provisioning.

## Parent and guardian progress

The Student deployment now provides `/family` for the existing parent role. Parent-only users go there from the signed-in app. Dual-role users retain their student dashboard and have a Family progress link. Parent memberships never add student academy choices. A family member selects a verified learner and academy before any progress is shown. Existing academy invitation codes are supported. Registration contact details alone grant no access.

The [Project B migration](../supabase/migrations/20261228000300_guardian_progress.sql) replaces global parent and learner uniqueness with one link per academy, parent and learner. It preserves existing records and narrows guardian reads of classes, sessions and enrolments. The report derives both identities and academy from the authorized relationship and current login. It requires active parent and learner memberships, a verified link and active enrolments for class data. Academy-wide assignments and graded exams can appear without a class. Revoked links, inactive memberships and unrelated identities cannot retrieve a selected report.

- Class summaries include corrected present, late, absent and excused counts and completed recordings out of published class recordings with a source. Unmarked sessions are excluded. Individual video passes outside enrolled classes are excluded.
- Coursework shows the current status, marks and latest feedback for published assignments. Graded, submitted exams use the marks available in the original grading snapshot. If the scale is unavailable, only earned points appear. Dates are UTC. The report does not return learner answers, answer keys, media identifiers, payment data or contact details.
- The isolated Project B migration passed twice in the replay and on PostgreSQL 17. It exercised two academies including independent links for the same family, unverified links, unrelated users, suspension on either side, paused enrolments, corrected attendance, recording completion, revised work, feedback, a changed exam scale, privacy and rollback.
- Student passed 158 tests, lint, type checks and build. All 19 script tests and 36 signed-out checks passed, including login redirection for the family page. The generated inventory covers 57 relations and 29 routines. Local Chromium used the synthetic PostgreSQL result at 390 and 1366 pixels to verify keyboard selection, feedback, scores and layout.

### Project B family verification

The owner supplied five true flags for verified links, academy isolation, progress and results, suspension protection and fixture rollback. The shared SQL matched the branch migration. The success marker is set after the rollback assertions. Replaying the Project B export reproduced all five flags twice. Project B denied anonymous calls to both new functions with SQLSTATE `42501`. All 38 signed-out checks passed.

The separate `python3 -B scripts/project_b_sessions.py --family` journey uses new parent, learner and manager accounts across two synthetic academies. It checks verified and revoked links, attendance corrections, recording totals, marks and feedback, an exam without a historical scale, academy switching, paused enrolment, suspension and logout. The cleanup handler rotates passwords, bans the three accounts and suspends all six memberships. Confirm the final cleanup status after any run.

All 17 offline runner checks passed, including simulated failure cleanup. Chromium at 390 and 1366 pixels verified the report assertions against synthetic data. The initial preflight stopped before creating accounts. The republished temporary key subsequently passed Project B Auth admin and REST checks.

### Authenticated family results

Run `m4-1ebf315bb11b0286` passed using local Student and Manager builds with live Project B authentication and database access. A parent signed in with no verified learners. An unverified link failed, and verification enabled the report. Corrected attendance showed one late and zero absent. The report showed one of one recordings completed, an assignment marked 8/10 with teacher feedback and a four-point exam result without an invented grading scale. Private answers, the recording source and an unpublished task stayed out of the displayed report. The learner could not open the parent page.

The same family’s second academy showed no progress from the first. Pausing enrolment removed the class results. Suspending either membership denied the saved report URL and restoring it returned access. Revoking the link denied the saved URL again. All three users logged out. Project B rejected Manager refresh before cleanup.

The runner rotated passwords and disabled the synthetic identities. Independent Auth and database reads confirmed all three bans and six suspended memberships. The two synthetic academies and their test records remain isolated for audit. The owner requested that the temporary Project B key stay configured for continued testing.

## M4 communications checkpoint

The existing announcement flow passed with local portals and live Project B Auth and database access. Run `m4-2b87daa69b48c53b` covered publication windows, drafts, staff-only notices, class enrolment changes, archives, academy switching, denied teacher publication and both logouts. Supabase rejected Manager refresh before cleanup. Independent reads confirmed two banned accounts and four suspended memberships in each run, including earlier run `m4-91a45140d0fa1ef2`. The temporary key remains configured at the owner's request.

Commits `32ed0a6` and `c2cd823` on `feature/lms-m4-learning-delivery` introduce the inbox and checks. The Student messages page, selected family report and Manager inbox use an authenticated RPC. Staff publish from the existing Manager announcements module. Notices target an academy, audience or class. The inbox displays up to 80 current notices. Messages are in-app only. Private replies connect active administrators to individuals, including guardians on a specific verified learner link. Learners cannot browse or message one another. Unread totals update on load, refresh and message actions. Private mail is paged in groups of 20. No email or SMS is sent.

Local checks passed for 161 Student tests, 154 Manager tests, both linters, type checks and builds, 20 script tests, 18 offline runner tests and 40 signed-out smoke checks. Six isolated Chromium scenarios exercised student, guardian and staff views at 360 and 1366 pixels using simulated responses. They checked reply focus, plain text rendering, mark read, retry with the original nonce and horizontal overflow. The migration passed twice on PostgreSQL 17 and twice during the isolated Project B export replay. The inventory now checks 57 relations and 30 RPCs.

### Hosted communications verification

Project B (`xqdnmvnzrgawadooshhl`) accepted the management credential. The guardian prerequisite existed and the inbox function and table were absent. The Management API ran `20261228000400_communications.sql` directly against Project B. Announcement scope, private replies, read receipts, retry safety, suspension protection and fixture rollback all passed. A second query verified the installed function, authenticated execution, anonymous denial, private schema and row security. The inventory found all 57 relations and 30 functions with no missing invitation columns.

The first Chromium run (`m4-4a5701313857c436`) timed out waiting for the Manager view of a parent message. The database recorded the message. The runner now waits for the message in a conversation article and checks refresh completion. All 18 offline runner tests passed.

The fresh run (`m4-163e30accce44aac`) passed using local portals with hosted Project B Auth and data. It covered publication windows and class access, student and guardian conversations with the manager, a read receipt, privacy between participants, academy switching, teacher notices after a role change, and denial of teacher publication. All three logouts passed. Manager refresh was rejected before cleanup. Project B recorded four messages and one receipt for the successful run.

Independent database checks after each run confirmed three banned accounts, six suspended memberships, zero sessions and zero active refresh tokens per run. Synthetic records remain for audit. The Cloud credentials were left in place. Discussion moderation is covered below. The final review is linked above.

## Discussion moderation and in-app notifications

Project B received `20261229000100_discussion_updates.sql` through the Management API after two successful isolated PostgreSQL 17 applications and two export replay applications. All five hosted checks passed for moderation, class scope, notifications, audit and fixture rollback. The inventory confirmed 57 relations and 32 routines. Direct authenticated writes to threads and replies are denied. The moderation history and notification receipts are private.

Students can create topics, reply and report a topic or reply. On the Manager forum, administrators and content managers can moderate academy discussions. Teachers can review and respond in assigned classes. Reports appear first. Moderators supply a reason when dismissing reports, hiding or restoring content, closing topics or reopening them. Restored topics stay closed until reopened.

The inbox shows the latest 20 unread updates from the current announcement feed and visible replies by others on a student's own topics. Read state follows the selected role and verified family link. The inbox badge includes unread private messages. Updates refresh on return to the tab, on inbox activity and every 90 seconds while visible. These notifications stay in the portals. No email, SMS or external push delivery was enabled.

| Live run | Verified behavior | Independent cleanup |
| --- | --- | --- |
| `m4-781df2232dced22b` | Topic creation, reporting, teacher assignment, reply visibility and attribution, close and reopen, read persistence, academy switching. Seven audit entries and two receipts. | 2 banned, 4 suspended memberships, 0 sessions, 0 active refresh tokens |
| `m4-dfd26b88a52b58d2` | Guardian read persistence, separate student and staff counts, teacher notices, four private messages, read receipt and cross-academy isolation. | 3 banned, 6 suspended memberships, 0 sessions, 0 active refresh tokens |

Both runs used local portal builds with live Project B accounts and data. Manager refresh failed after logout before cleanup in both runs. The test accounts remain disabled and synthetic records remain for audit. Both builds, lint and type checks passed, along with 162 Student tests, 154 Manager tests, 20 script tests, 19 offline runner tests and 48 signed-out checks. The final review is linked above.
