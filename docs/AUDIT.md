# Recovery audit

**Current recovery status** — [All four Project B scripts were recovered and replayed locally](M1-REPLAY.md). Earlier missing-source observations describe the original checkout. Full service recovery remains open.

The reviewed baseline is 4ffa11c. Both Next.js 16 apps use React, TypeScript, server routes, Supabase SSR cookies, PostgreSQL and private Storage. Netlify configuration in each app selects the Next.js plugin. Hosted branch rules are unknown.

| Priority | Evidence | Required action |
|---|---|---|
| Critical release gate | supabase/migrations contains only the recording index. The previous schema history is absent. | Reconcile Project B definitions and prove disposable replay before release. |
| High | Both builds now pass with Project B settings. Project B accepted the publishable key. Both authenticated dashboards rendered. | Repeat after changes to session handling. |
| High | manager/src/lib/supabase.ts chooses an active staff membership. student/src/lib/auth.ts resolves active roles. Local tests cannot establish hosted policy behavior. | Extend the sampled Project B checks to remaining policy combinations. |
| High | Both uploadGuard.ts modules expect a boolean quota RPC. | Preserve the verified shared 12-attempt limit across workers. |
| Medium | Manager demo data and mock upload tests do not establish live billing, storage or dashboard operation. | Review signed links that remain usable until expiry after suspension. Billing remains outside this rehearsal. |
| Medium | Message redaction now covers Manager role lookup and database response paths. | Review remaining user-facing validation and authentication messages during staging acceptance. |
| Low | Two independently deployed upload guards need synchronized changes. | CI compares the two files. |

The Student proxy checks sessions and portal access. Manager checks memberships and uses permissions.ts for module actions. Application checks complement database policies. The production Manager sign-in page rendered locally. The previous authenticated rendering error has a request-order regression test. See [authenticated results](M1-LIVE.md) and TESTING.md for coverage.
