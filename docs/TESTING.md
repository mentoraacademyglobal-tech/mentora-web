# Verification

After installing from the README, run in each application directory

```sh
npm run lint
npx next typegen
npx tsc --noEmit
npm test
npm run build
```

Run Manager tests again with TZ=UTC and TZ=Asia/Colombo. From the root run

```sh
python3 scripts/schema-contract.py > /tmp/mentora-inventory.sql
diff -u supabase/checks/inventory.sql /tmp/mentora-inventory.sql
cmp student/src/lib/uploadGuard.ts manager/src/lib/uploadGuard.ts
npm test --prefix scripts
```

GitHub Actions runs tests, lint, type checks and Next.js builds. When MENTORA_STAGING_PUBLISHABLE_KEY is present, CI checks for a publishable key, calls Project B Auth settings and fails if rejected. Push and pull request jobs without the variable use an offline.invalid build configuration with an inert placeholder and a warning. Those builds check compilation only. A manual verification requires the variable. No job deploys or uploads a portal bundle.

To enable the Project B check, open repository Settings → Secrets and variables → Actions → Variables → New repository variable. Name it MENTORA_STAGING_PUBLISHABLE_KEY and use only the Project B publishable key. The workflow reads vars, not secrets. A future feature branch push picks up the variable. Workflow dispatch is available only after the workflow exists on the default branch. No merge is needed to test a push.

| Suite | Historical report | Current baseline | Recovery branch |
|---|---:|---:|---:|
| Student | 83 | 77 | 106 |
| Manager | 19 | 15 | 35 |
| Database | 9 | 0 | 14 |
| Cross-portal quota | — | — | 3 |
| Total | 111 | 92 | 158 |

The baseline lacked scripts/staging.test.mjs and the scripts package. The six Student and four Manager test differences cannot be mapped to lost cases without the original files. The new suites cover request timing, active role lookup, suspension responses, specialist module grants, multipart limits, rejected quota calls, simulated uploads, actual index behavior, database restore and catalogue reporting. The same guard tests run in both portals. Counts do not imply historical coverage parity.

Lint, type checks and local tests passed. Both local production builds and sign-in pages passed with Project B settings. Signed-out redirects were confirmed. Migration history checks used synthetic data only. See [live results](M1-LIVE.md) for separate authenticated checks.

## Project B smoke checks

Build both apps with the Project B public settings and demo mode disabled. Start Manager on 127.0.0.1 port 3000 and Student on port 3001 using npm run start with the README hostname and port options. Enable NODE_USE_ENV_PROXY=1 on the cloud machine. From the repository root run

```sh
node --use-env-proxy --test scripts/project-b-smoke.mjs
```

These nine additional checks passed separately from the 158 local tests. Three use live Project B APIs and six use local portals without a session. The Storage check covers anonymous listing only. Neither signed download expiry nor migration history can be established by this suite.

The Student route tests simulate Supabase responses for start/resume, grading retries, recording progress and private download signing. They confirm that the runner gets an error on incomplete grades, that zero is accepted, and that the app requests a fresh 60-second link. The live rehearsal checked grading, signing and expiry separately.

Invitation coverage includes two Student query tests, four Manager onboarding tests and a disposable PostgreSQL inventory test. The tests verify query construction, read versus write permission, organization filters, revocation and missing column reporting. They do not issue any invitations or validate a live redemption.

The Manager membership tests simulate active access, suspension, restoration, role and organization changes, logout and a database error. Student proxy tests use real Next.js requests with simulated authentication and access responses. The cross-portal tests import both upload guards independently, simulate one shared RPC response sequence, and test identity separation and the 60-second boundary with a controlled clock. These checks cannot establish how the hosted database counts attempts.

The latest run passed 158 local tests and nine additional checks (six local, three Project B). Both builds, type checks, lint and the two Manager timezone runs passed. Repeat runs are counted once.
