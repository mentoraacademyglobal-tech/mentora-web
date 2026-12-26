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

1. M1 foundations remains open until live staging checks, reproducible schema, restore, both builds and verified remote backup pass.
2. Proposed M2 after review covers Manager and academic operations. Complete staff and learner management, classes, enrolments, timetables and attendance. Require persisted changes, role-scoped navigation, audit evidence and desktop/mobile acceptance.
3. Follow with learning delivery, assessments, recordings, progress, parent reporting, announcements and messaging. Verify end-to-end journeys and accessibility.
4. Complete payment, inventory, order, entitlement and reporting workflows using approved test integrations. Reconcile totals and retry behavior.
5. Release review requires repeatable installs, monitoring, restore drills, documentation, no unresolved Critical or High issues and separate production approval.
