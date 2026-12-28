# M4 · Learning delivery and assessments

Started from the [M3 staging sign-off](M3-ACADEMICS.md) at `a363bd9`. The delivery plan places learning delivery and assessments next. This first increment connects Manager coursework publication to Student reading.

## Findings and implementation

Manager already writes coursework to `mm_assessments`. The Student Assessments page read the separate online exam and attempt tables only. The new Coursework section displays published assignments in Assessments and on each enrolled class page. Existing exams and attempts retain their original paths.

- Assessments includes academy-wide work and the learner's active classes. Class pages show only work for that class.
- The selected academy and the learner's own active enrolment constrain the database query. A second check on returned rows protects users with additional staff roles. Paused enrolments do not qualify.
- Upcoming and undated work appears first. Past deadlines are in a separate view. Each page contains up to ten assignments. Dates use the academy time zone. An absent time zone defaults to Asia/Colombo, and an invalid one uses UTC.
- Instructions expand in place. Marks shown are the available marks. A past deadline describes timing only and makes no claim about submission status.

## Evidence

Student lint, types, build and 134 tests passed. The isolated Project B replay verified admin publication, draft and archive visibility, suspended membership, paused enrolment, academy isolation and fixture rollback. The generated database inventory is unchanged. All 24 signed-out checks passed, including the Student assessments redirect and denial of anonymous coursework reads. Local Chromium checks at 390 and 1366 pixels used synthetic records to test instructions, time conversion, deadline links and horizontal fit.

No hosted data was written. There is no new SQL migration. The owner confirmed the previous temporary key was revoked and no admin binding was present. The authenticated hosted coursework journey remains unverified.

## Next increment

Verify Manager-to-Student publication with temporary synthetic identities. Define the submission, resubmission, late-work and marking rules before storing coursework responses. Add feedback and progress views with explicit learner, teacher and guardian access tests. The broader learning delivery review also covers recordings, progress and communication.
