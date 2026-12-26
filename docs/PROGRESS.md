# M1 recovery handover

Branch feature/lms-m1-recovery starts at 4ffa11cd00b99e037c54fea9f9406c8bc8873420. Use git rev-parse HEAD for the backup commit and git diff --name-status 4ffa11c HEAD for its file manifest.

## Recovery evidence

GitHub advertised only main. Local refs, reflog, stash, object checks and workspace search found none of f32ec4d, b1a68c6, 61b3093, 623ac29 or 5b22144. Their uncommitted follow-up work and schema exports were unavailable. Only the recording migration survived. There was no previous docs tree, scripts package, workflow, staging, checks or proposals directory. Remote unadvertised objects and the previous machine remain unknown. The current work is reconstructed.

## Changes and results

- e8700c8 introduced request-time Student sessions, active role filtering, Manager error redaction and specialist tests.
- 2595a97 integrated mm_take_upload_slot with local limits, streamed size checks and existing signature validation.
- 98c1bff and ee5fe0c added metadata queries and PGlite checks. The synthetic restore preserved rows and enforced the recording index.
- 1d68e1f added mocked upload and account access tests. 20d43d5 added CI.
- Both app installations, type checks and tests passed again from a clean archive. Both lint runs and Manager timezone runs passed. See TESTING.md for counts and build results.
- Both production builds passed with the Project B URL and publishable key present, demo mode off. Both local /login pages returned 200. Signed-out Student dashboard, messages and profile returned 307. Manager dashboard streamed a Next.js redirect to /login. No authenticated session was verified.
- 124 local tests passed including 11 PGlite tests. The new migration report was tested in a read-only transaction with synthetic history. Both lint and type checks, inventory comparison and Manager timezone runs passed.

## Outstanding release gates

1. Publish the pending restricted network rule for xqdnmvnzrgawadooshhl.supabase.co and connect the authorized Project B integration. The proxy rejected the tunnel with HTTP 403 before Supabase could validate the key. Follow STAGING.md and SCHEMA-REVIEW.md. No remote database was changed. Recover verified DDL before adding staging migrations.
2. Verify account lifecycle, roles, exam and recording behavior, cross-instance quotas, private Storage, authenticated dashboards and authenticated Student rendering.
3. Confirm hosted restore capability and complete a disposable full rehearsal.
4. Verify both Netlify sites and any other deploy hooks exclude the feature branch from production. Git read succeeded. Write permission and branch protection remain unknown. Push only when safe and compare the remote branch SHA with local HEAD. Until then download the verified bundle and source ZIP.
5. Review M1 evidence before starting M2. No merge, production access or deployment occurred.
