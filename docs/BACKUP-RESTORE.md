# Recovery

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
