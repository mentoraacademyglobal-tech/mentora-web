# Recovery audit

The reviewed baseline is 4ffa11c. Both Next.js 16 apps use React, TypeScript, server routes, Supabase SSR cookies, PostgreSQL and private Storage. Netlify configuration in each app selects the Next.js plugin. Hosted branch rules are unknown.

| Priority | Evidence | Required action |
|---|---|---|
| Critical release gate | supabase/migrations contains only the recording index. The previous schema history is absent. | Reconcile Project B definitions and prove disposable replay before release. |
| High | Both builds now pass with Project B settings. Project B accepted the publishable key. Authenticated user flows remain unverified. | Verify authenticated rendering with approved synthetic accounts. |
| High | manager/src/lib/supabase.ts chooses an active staff membership. student/src/lib/auth.ts resolves active roles. Local tests cannot establish hosted policy behavior. | Verify all roles, multiple organizations, suspension and private file access in staging. |
| High | Both uploadGuard.ts modules expect a boolean quota RPC. | Confirm the actual signature and behavior across workers. |
| Medium | Manager demo data and mock upload tests do not establish live billing, storage or dashboard operation. | Exercise synthetic staging journeys and verify signed URL expiry. |
| Medium | Message redaction now covers Manager role lookup and database response paths. | Review remaining user-facing validation and authentication messages during staging acceptance. |
| Low | Two independently deployed upload guards need synchronized changes. | CI compares the two files. |

The Student proxy checks sessions and portal access. Manager checks memberships and uses permissions.ts for module actions. Application checks complement database policies. The production Manager sign-in page rendered locally. The previous authenticated rendering error has a request-order regression test. No current signed-in evidence is available. See TESTING.md for actual coverage.
