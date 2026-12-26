# Recovery

**Current recovery status** — [All four Project B scripts were recovered and replayed locally](M1-REPLAY.md). Earlier missing-source observations describe the original checkout. Full service recovery remains open.

Verify the Git bundle with git bundle verify inside a repository. Restore into an empty destination with

```sh
git clone -b feature/lms-m1-recovery mentora-m1.bundle restored
git -C restored fsck --full
git -C restored rev-parse HEAD
```

Compare HEAD with the handover and SHA256SUMS. The source ZIP omits history. Store both privately outside Cloud. Configuration values must be reattached separately.

Run npm test --prefix scripts for a disposable PGlite dump and reload. It compares synthetic activity rows and checks uniqueness after restoration. It covers one fixture and its index only.

For hosted recovery first confirm provider backup retention, restore destinations, plan entitlements and recovery objectives. Obtain a protected schema and migration-history backup, then a separately encrypted authorized data backup. Keep secrets, raw exports and personal records outside Git. Export private objects separately with object paths, checksums, bucket limits and policy definitions. Database backups alone cannot recover file bytes.

Rehearse restoration only into a new disposable isolated destination with outbound messages disabled. Verify schema inventory, foreign keys, row counts, membership decisions, exam grading, progress and file checksums. Test new signed links and measure recovery time. Do not restore over either hosted project. If a rehearsal fails, stop promotion, preserve evidence and keep the last verified application build. Review a forward correction before any database rollback. Hosted recovery and storage restore remain untested.

## Project B sample recovery

The separate sample directory in the recovery ZIP contains a sanitized relational model, routine names, four owner-reported migration entries, synthetic rows and one test PNG. The sample is deliberately outside Git. Use the matching source ZIP, Node 24 and a trusted copy of the package. From the extracted mentora-web directory run

```sh
(cd ../sample && sha256sum -c SHA256SUMS)
npm ci --prefix scripts --ignore-scripts
node scripts/restore-sample.mjs ../sample
```

Stop if a checksum fails. The restore command needs no credentials or network. It builds a temporary model, imports the sample, dumps its data directory and loads a second in-memory PGlite instance. Both instances close on completion. Never apply this model to Supabase.

### Verified scope

- Project B read-only REST requests used the previous M1 synthetic fixture identifiers and academy filter. UUIDs were remapped consistently and the object path replaced locally. The source was read in separate requests without a transaction-wide snapshot.
- The API described 71 relations and 582 columns, including all 57 required names. The 43 RPC paths included the 25 required names. API relations can include views. The earlier count of 70 public tables came from the database catalogue.
- All 20 rows in 14 populated relations matched after reload. All remaining model tables were empty. The model enforced 13 internal foreign keys, primary keys, reported required fields and the surviving recording index. Two submitted scores were 2 and one attempt remained unsubmitted. A completed recording retained position 19 and duplicate completion failed on the expected index.
- The original synthetic private material matched the known 68-byte PNG. The restored resource path resolves to those bytes with the expected SHA-256. No other Storage files are included.
- The four owner-reported migration names and versions passed the history query after local reload. This checks metadata only. No migration bodies were exported or replayed. The model maps app_role to text and omits server defaults, full constraints, external references, policies, grants, triggers, function bodies, Auth and Storage services. It cannot establish hosted recovery time or data loss limits.

### Full verification still needed

Obtain Project B backup status, latest successful restore point, retention and point-in-time recovery entitlement from the provider. The application key does not supply management access. Use a Project B scoped, read-only database connection or a protected schema archive to obtain PostgreSQL definitions and migration history including statements. Confirm the project reference before export. Keep the archive encrypted and outside source control. Review for secrets and outbound triggers before replay. Use an isolated local Supabase stack with matching extensions and email delivery disabled. Restore reviewed schema and history, load only authorized synthetic data, compare the catalogue with SCHEMA-REVIEW.md and repeat M1-LIVE.md checks. Recover private objects separately into the isolated bucket, compare object bytes and MIME types, and verify access and expiry using newly issued links. Record elapsed time and the restore point. Never start an in-place restore on either hosted project.

## Recover the four Project B scripts privately

The supplied Project B metadata reports one nonempty SQL string per expected version. The four byte sizes in order are 312133, 9759, 1369 and 228. Fingerprints in scripts/verify-migrations.mjs cover the exact UTF-8 serialization of each PostgreSQL JSONB statements array. They do not directly hash a .sql file.

1. Confirm xqdnmvnzrgawadooshhl in the dashboard. Run only supabase/checks/project-b-export.sql in SQL Editor. This SELECT reads the four history entries in one snapshot. Export **all** results as CSV to private encrypted storage. Keep the original unchanged. Hex is reversible. Treat it as confidential SQL.
2. Open check-project-b.html locally in a trusted modern browser. To rebuild it use Node 24 and run `node scripts/build-verifier.mjs > ../check-project-b.html`. Select the CSV. No network access is needed. A missing row or checksum failure stops extraction. If the export is empty or fails verification, recheck project, versions and export completeness before proceeding.
3. After verification, save all four files privately. Review for secrets, personal data, data inserts, external calls and destructive statements. Never commit raw exports. Keep any sensitive files private. Check that SQL corresponds to reviewed staging definitions before any isolated replay.
4. Only replay in version order on a fresh local Supabase-compatible instance with outbound actions disabled. Verify grants, policies, schema, application behavior and the synthetic sample separately. Compare against the live catalogue for drift. Migration history alone does not preserve later manual changes, application data or private objects.
