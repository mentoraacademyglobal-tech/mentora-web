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

The GitHub workflow needs the repository Actions variable MENTORA_STAGING_PUBLISHABLE_KEY for Project B builds. It has read-only repository permissions and no deploy step. Hosted execution is pending.

| Suite | Historical report | Current baseline | Recovery branch |
|---|---:|---:|---:|
| Student | 83 | 77 | 86 |
| Manager | 19 | 15 | 27 |
| Database | 9 | 0 | 11 |
| Total | 111 | 92 | 124 |

The baseline lacked scripts/staging.test.mjs and the scripts package. The six Student and four Manager test differences cannot be mapped to lost cases without the original files. The new suites cover request timing, active role lookup, suspension responses, specialist module grants, multipart limits, rejected quota calls, simulated uploads, actual index behavior, database restore and catalogue reporting. The same guard tests run in both portals. Counts do not imply historical coverage parity.

Lint, type checks and local tests passed. Both local production builds and sign-in pages passed with Project B settings. Signed-out redirects were confirmed. Migration history checks used synthetic data only. Live checks are listed in STAGING.md.
