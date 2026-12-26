# M1 audit and release decisions

This review covers the recovery branch and Project B. No production access or deployment is included. See the [completion report](M1-COMPLETION.md) for scope and the [live](M1-LIVE.md) and [restore](M1-REPLAY.md) reports for evidence.

| Area | Verified | Decision or remaining action |
|---|---|---|
| Source recovery | Reconstructed work is backed up on the feature branch. GitHub advertised the same commit as the independent clone at 17e5753. | Keep the raw migration package outside Git. Historical missing commit objects remain unavailable. |
| Deployment | Owner screenshots show main-only branch deploys, PR previews and no build hooks on both portals. Repository webhooks were empty. The listed integrations were Codex and Netlify. | Keep pushes confined to the feature branch. A PR can start a preview. Main was unprotected at the last check. Review branch protection before release. |
| Temporary access | The admin key still worked during the audit. Both temporary identities were independently confirmed banned with suspended memberships. | Owner should revoke the temporary key and remove the Cloud secret. Never put an admin credential in the CI variable. |
| Schema and recovery | Four original migrations replayed in disposable PostgreSQL. The latest Project B REST definitions and paths matched the archived API metadata. | API metadata omits underlying bodies and policies. Compare live catalogue definitions before release. No scheduled backups on the observed Free plan. Test protected backups of real service state separately. |
| Authorization | Nine role categories sampled. Active, suspended and archived memberships and two synthetic organizations exercised. Student expiry simulated. | Complete end-to-end teacher and parent journeys, live session expiry and the full role/action matrix before release. Admin and super admin both have wildcard Manager navigation permissions. Check privileged operations independently at the server and database layers. |
| Rendering and diagnostics | Student initializes the server client after connection(). Authenticated dashboard, messages and profile rendered. Manager membership diagnostics log only a constrained error code. | Preserve regression tests. This review covered targeted paths and does not certify every application log. |
| Private media | Both upload routes exercised. Thirteenth Student attempt denied across processes. Fresh links denied after suspension. | A previously issued link worked during suspension until expiry. The route requests 60 seconds. Review whether immediate revocation is required before release. |
| Exam and playback | Private answer snapshot, retries, enrollment and one completion event verified. Recovered SQL applies 30 seconds of delivery tolerance. | Live tests bracketed the boundary with 68 and 98 second submissions for a one-minute exam. Confirm desired policy before changing the rule. |
| CI | Read-only permissions, no deployment job, no published build artifact. Compile-only builds do not authenticate. | Configure the Project B public variable for live GitHub validation. Keep genuine staging builds and smoke checks separate from offline compilation. |

## Rollback and recovery

Keep the last verified commit and private migration archive available independently. For a staging application regression, stop promotion, reproduce on an isolated checkout of the last passing commit and propose a forward correction on a feature branch. For a database regression, preserve the current evidence and rehearse recovery in an isolated destination using [the recovery procedure](BACKUP-RESTORE.md). Do not replay the baseline over an existing database. Reverting application code does not roll back database changes.
