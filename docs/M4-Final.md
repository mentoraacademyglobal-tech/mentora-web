# M4 final staging report

**Decision — M4 passed the scoped Project B checks.** Both portals ran locally against staging Auth and data. No production approval or deployment is included. The branch is `feature/lms-m4-learning-delivery`. The final application and test commits are `eb737ef` and `edfff14`. See the [implementation history](M4-LEARNING.md) for the individual migrations and earlier runs.

## Live acceptance evidence

| Journey | First run | Final run | Verified outcome |
|---|---|---|---|
| Coursework | m4-425ad99a075b36dc | m4-a821fa71f85ae460 | A learner submitted, revised and received 8/10 and all three feedback messages. Incorrect teacher, finance, suspended, stale and wrong-academy requests were denied. |
| Recordings | m4-f4d5d4e83442b088 | m4-229a30c20a2e19a3 | Resume, keyboard seek, completion retries, rewind, expiry, revocation, pass and enrolment checks passed. The audit recorded one completion. |
| Family and exams | m4-95a7e5982b3ec019 | m4-8a48f82aff58b11b | A verified guardian saw corrected attendance and results. Suspension, another academy and revocation removed access. The final run added a keyboard-driven exam. A saved choice survived reload, a changed retry preserved 3/3 and the guardian saw the score without the answer. |
| Discussions | m4-de196cb597c7627d | m4-b0eb03cbdabf1e42 | A learner reported a reply. Only an assigned teacher could review it as a teacher. Hiding and restoring the reply changed notifications. Closing prevented replies. Reopening and persistent read state passed. |
| Inbox | m4-a02ad53eb3577e2b | m4-dd7de2cb35484927 | Publication windows, academy and class scope, separate student and guardian replies, staff role changes, read receipts and guardian notification persistence passed. |

Both rounds used fresh synthetic identities. The first round identified accessibility issues. All five final journeys passed on the rebuilt portals with logout and Manager refresh denial before cleanup. The test runner disabled 24 accounts and suspended 48 memberships across these two rounds. Independent Project B queries verified each run. A wider query limited to M4 run metadata and matching synthetic email addresses found **48 of 48 accounts banned and 96 of 96 memberships suspended across 20 runs**, with zero sessions and zero unrevoked refresh tokens. Test history remains available for audit. The existing Cloud credentials were retained as requested.

## Accessibility

Axe-core 4.14.0 checked WCAG 2.0 and 2.1 A and AA rules in Chromium at 390 and 1366 pixels. All 22 final scans reported zero automated violations and zero document overflow. States included coursework, marking, the recording library and player, an active exam, family results, the new-topic dialog, a discussion thread, moderation and both inboxes.

The review found low contrast on small labels and mismatches between visible and accessible names. Changes improved contrast, made inbox counts and playback speed accessible, and provided a focus target for the Student skip link. The moderation screen now moves focus to its heading after navigation and uses a multiline reason field so Enter cannot accidentally select the first decision. Keyboard checks covered both skip links and mobile drawers, dialog entry and return, Tab, Shift+Tab, Escape, seeking, radio choices and exam submission.

## Security and repeatability

- Both portal builds, lint and TypeScript passed. Student passed 162 tests, Manager 154, scripts 20 and the offline runner 21. All 52 signed-out checks passed.
- The hosted inventory confirmed 57 relations and 32 public application routines. All five [read-only security checks](../supabase/checks/project-b-m4-access.sql) passed on Project B and in the isolated replay. They check 14 function signatures, 14 tables, private storage, direct write restrictions and row security. The forum and private communications checks use the signed-in user's role and academy.
- The isolated replay verified the baseline export and reapplied the M4 migrations. PostgreSQL 17 concurrency tests allowed only one write in each of ten simultaneous marking and resubmission races.
- Production dependency audits found no known vulnerabilities at review time. A scan of 50 client JavaScript chunks found no matching privileged credential patterns. This review covered application access controls and configuration. It was not a penetration test.
- To repeat the browser checks on local Project B builds, run `MENTORA_AXE=1 python3 -B scripts/project_b_sessions.py --m4` and repeat with `--recordings`, `--family`, `--discussion` and `--notices`. Each invocation provisions and disables its own synthetic users. The optional scan fails on detected violations or document overflow.

## Limits and follow-up

The recording journey simulated the external video provider while using real staging authorization and progress records. Automated scans excluded iframe contents. Manual screen-reader testing, other browsers and real provider playback remain release checks. These results do not certify WCAG conformance. Coursework submissions support text and notifications stay in the portals. Before release, review credential expiry, monitoring, backups and operational readiness separately. The next planned milestone covers payments, inventory, orders, entitlements and reporting.
