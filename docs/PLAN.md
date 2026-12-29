# Delivery plan

Preserve the two independent Next.js deployments. Use Supabase Auth identities linked to profiles, organizations and active memberships. Link classes and enrolments to sessions, recordings and assessments. Keep grading snapshots private, track activity independently of playback position, and authorize private media through database and Storage policies.

| Role | Journey to verify | Boundary |
|---|---|---|
| Super admin | Academy settings → staff roles | Privileged changes audited |
| Manager (admin) | Dashboard → students → classes → invoices | Organization scope, no super-admin role changes |
| Teacher | Lessons → attendance → assessments | Assigned classes |
| Student | Dashboard → classes → recording → exam → report | Active enrolment and own data |
| Parent | Linked learner → progress → report | Verified guardianship |
| Academic admin | Courses → exams | Academic actions |
| Finance admin | Invoices → payment review | Finance actions |
| Content manager | Resources → gallery | Content actions |
| Inventory manager | Products → orders | Inventory actions |

These are acceptance targets. Preserve database role identifiers. The Manager module matrix is in manager/src/lib/permissions.ts.

1. M1 foundations and security reached the [staging checkpoint](M1-COMPLETION.md).
2. M2 user management, authentication and permissions passed the [scoped staging checks](M2-REPORT.md).
3. [M3 academic management](M3-ACADEMICS.md) passed staging checks for enrolments, classes, teacher assignments, timetables, attendance and reports. Credential cleanup is recorded in the report.
4. [M4 learning delivery and assessments](M4-LEARNING.md) passed the [Project B staging review](M4-Final.md) for coursework, recordings, exams, progress, family reporting, announcements, messaging and moderation.
5. [M5 commerce](M5-COMMERCE.md) is underway. Complete payment, inventory, order, entitlement and reporting workflows using approved test integrations. Reconcile totals and retry behavior.
6. Release review requires repeatable installs, monitoring, restore drills, documentation, no unresolved Critical or High issues and separate production approval.
