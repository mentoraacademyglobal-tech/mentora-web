# Mentora Academy · M1 completion report

**Decision — Ready for owner review of the staging foundations. Production remains on hold.** The verified scope covers both applications, Project B synthetic journeys, original migration replay with local service fixtures, and a recoverable feature branch. The review does not establish full LMS readiness or hosted disaster recovery.

Branch `feature/lms-m1-recovery` began at `4ffa11c`. The verified recovery commit is `17e5753`. The CI correction is `2d00ea6`. Use the [branch comparison](https://github.com/mentoraacademyglobal-tech/mentora-web/compare/4ffa11c...feature/lms-m1-recovery) for changed files. Private SQL, raw exports and credentials are excluded.

## Verification totals

**158 local tests plus nine smoke checks passed.** Student contributed 106, Manager 35, database and export 14, and shared quota three. Manager passed in UTC and Asia/Colombo and is counted once. Six smoke checks used local signed-out portals. Three used live Project B APIs. The authenticated rehearsal and migration replay are separate evidence.

| Milestone | Result and evidence | Remaining limits |
|---|---|---|
| M1.1 Recovery | Reconstructed missing work, recovered four SQL scripts separately, cloned and verified the GitHub backup. | Lost historical objects were unavailable. |
| M1.2 Startup | Both local production builds used the verified Project B key with demo disabled. Both login pages and dashboard redirects passed. | Hosted production was outside scope. |
| M1.3 Database | All four fingerprints matched. Isolated reload preserved 70 public tables, 313 public policies, seven Storage policies and 582 mapped columns. All 57 required relations and 25 function names passed. Current API metadata matched all 71 definitions and 115 paths from the earlier capture. | REST metadata cannot prove that every live policy, grant or function body is unchanged. |
| M1.4 Access | Live tests sampled nine roles, membership changes, logout, organization separation and access removal. The final read confirmed both synthetic bans and suspensions. | Session expiry was simulated. Full role journeys and all policy combinations remain open. |
| M1.5 Rendering | Next.js request-time initialization preserved. The earlier authenticated browser run covered Student dashboard, messages and profile and the Manager dashboard at two widths. | No fresh login during closeout. Accounts stayed disabled. |
| M1.6 Diagnostics | Manager role errors are reduced to a safe code. Regression tests cover targeted error paths. | Broader logging and production monitoring remain release work. |
| M1.7 Storage | Private uploads, file validation, access checks, expiry and cross-worker limits verified. | A previously signed link may work until expiration. |
| M1.8 Learning | Exam access, snapshot grading, retries, timer, playback and exactly one completion on replay verified. | The SQL specifies 30 seconds of grace. Exact live cutoff was not timed. |
| M1.9 Recovery | Repeated isolated restore of the four scripts, 20 synthetic rows and sample file verification. A new private exam snapshot, upload quota and access rules survived reload. | Local Auth and Storage fixtures. No provider restore, complete object archive or historical private paper backup. |
| M1.10 CI | All three jobs passed on the corrected workflow. Local Project B builds and live smoke checks passed separately. | GitHub portal builds used the offline path. Configure the public variable for staging validation on GitHub. |
| M1.11 Handover | Updated [audit](AUDIT.md), [verification](TESTING.md), [progress](PROGRESS.md) and [recovery](BACKUP-RESTORE.md). | Owner review before M2. |

## GitHub Actions incident

[The initial run](https://github.com/mentoraacademyglobal-tech/mentora-web/actions/runs/51963267027) passed contracts, installation, lint, type checks and portal tests. Both portal build steps exited immediately. The GitHub integration returned 403 for repository variable management. The [corrected run](https://github.com/mentoraacademyglobal-tech/mentora-web/actions/runs/51963708290) confirmed the variable was unavailable by selecting the offline path. Both jobs ran Next.js builds. When a key is supplied the workflow validates it against Project B and fails on rejection. A compile-only success does not establish live staging connectivity. No deploy steps were added.

## Owner actions and release hold

1. In Project B settings, revoke the temporary testing key after confirming its label. Remove MENTORA_PROJECT_B_ADMIN_KEY from Cloud settings, publish and restart the environment. The key still worked at closeout. Keep the publishable key separate.
2. Follow [Testing](TESTING.md) to enable GitHub staging validation. Preserve the private migration package separately in encrypted storage.
3. Review the [authenticated evidence](M1-LIVE.md), [replay limits](M1-REPLAY.md) and [release decisions](AUDIT.md). Schedule a full isolated service restore with appropriate protected backups before production. The observed Free plan does not provide scheduled backups.

No merge, production approval or production deployment is part of this milestone.
