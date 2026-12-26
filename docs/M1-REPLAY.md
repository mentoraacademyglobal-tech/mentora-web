# M1 isolated Project B migration recovery

## Result

All 85 CSV data rows were assembled into four single-statement arrays. Each name, version, SQL byte count and SHA-256 matched the earlier Project B report. The four original scripts were extracted outside Git without editing them. The total is 323,489 bytes. The report hashes cover PostgreSQL JSONB array text. The private archive also includes separate SHA-256 values for the raw SQL files.

| Version | Migration | Bytes | Local transaction |
|---|---|---:|---|
| 20261225103108 | mentora_staging_baseline | 312133 | Passed |
| 20261225103129 | mentora_staging_portal_contract | 9759 | Passed |
| 20261225103252 | mentora_staging_upload_limit | 1369 | Passed |
| 20261225103424 | mentora_staging_column_grants | 228 | Passed |

## What the restore demonstrated

The replay used disposable in-memory PGlite databases, with no connection string, hosted account, email provider or external services. Each verified script ran as one transaction with its history entry. A data-directory dump was loaded in a second fresh instance. All four restored statement arrays still matched the owner fingerprints.

- The restored catalogue matched the supplied totals of 70 public tables, 313 public policies and seven Storage object policies. The earlier Project B API model matched all 582 column names and mapped types across 71 relations. All 57 required relations, nine invitation columns and 25 required routine names with executable overloads passed inventory checks.
- The private media bucket matched the 10 MiB limit and five MIME types. The synthetic PNG matched its known SHA-256 separately. A new locally prefixed test object was visible through the restored policies to an active enrolled student and disappeared from the same query after suspension.
- All 20 synthetic rows across 14 tables matched after import. The first attempt loaded progress first, firing the completion trigger and conflicting with the original activity insert. Loading original activity before progress preserved the original audit event. No migration or source fixture needed changes. A later progress update moved playback to 23 seconds with the original completion timestamp and only one event.
- A fresh local exam and its private answer snapshot survived reload. Resume returned the same paper without the grading key. A correct submission and an empty retry both returned 2/2. The recovered finish function allows 30 seconds of delivery tolerance. The sample omits private snapshots for its historical attempts, so those attempts were checked as rows only.
- Column permissions, private schema restrictions, active and suspended portal decisions and shared upload quota passed. The first slot was taken before the dump. Eleven more succeeded after reload and the next was denied.

## Repeat privately

Extract the source ZIP, sample directory and private migration ZIP separately. From the extracted mentora-web directory, use Node 24, check each archive's SHA256SUMS in its own directory, then run

```sh
npm ci --prefix scripts --ignore-scripts
node scripts/replay-project-b.mjs ../private/project-b.csv ../sample
```

The replay command accepts the verified CSV and a trusted sample directory. It reads no database URL. Preserve the private package in encrypted storage. Keep it outside Git. The recovered portal contract already includes the completion index. Do not apply the older standalone index as a fifth hosted migration.

## Limits

The harness supplies minimal local Auth and Storage tables, roles and auth.uid(), and simulates identity using PostgreSQL session settings. The application SQL and policies are recovered originals. This proves local application schema replay and sampled behavior. It does not recover hosted Auth credentials, all private objects, existing private exam snapshots, unrelated business data or unscripted changes. It does not verify a full Supabase service restore or a current point-in-time backup. The supplied Free plan screenshot excludes scheduled backups. Full recovery still needs protected data and object archives, drift comparison and a separate isolated Supabase service rehearsal. No hosted restore was attempted.
