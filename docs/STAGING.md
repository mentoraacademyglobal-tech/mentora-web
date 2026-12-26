# Project B

Only use project xqdnmvnzrgawadooshhl. In the Supabase dashboard choose Project Settings → API Keys → Publishable key. In Cloud environment settings set NEXT_PUBLIC_SUPABASE_URL to https://xqdnmvnzrgawadooshhl.supabase.co and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to the current public value. Save and publish. Confirm the running version and variable presence without printing values. Restart both apps, rebuilding any production bundles. For local machines use ignored .env.local files in both app directories. Leave demo mode unset. Use the Student site URL from the README.

A public key allows ordinary application access. Catalogue checks need an authorized Supabase integration. Verify the project reference before using the read-only queries in supabase/checks. Never paste privileged credentials into public settings. Never bootstrap the existing project.

## Repeatable acceptance checklist

See [the authenticated run and cleanup](M1-LIVE.md) for results and limitations.

1. Record the schema checks from SCHEMA-REVIEW.md. Confirm quota signature before uploads.
2. Use only synthetic users and memberships. Check login, dashboard, messages, profile, organization boundaries, role changes, expiry, logout and restoration after suspension. Disable temporary accounts afterward. Do not send invitations or emails.
3. Verify both routes against private mentora-manager-media. Check the 5 MiB receipt and 10 MiB Manager boundaries, MIME and signature rejection, signed downloads and expiry. Verify suspended users cannot request new links. Record the lifetime of already issued links separately.
4. Check the shared 12 attempts per identity per 60 seconds across two workers. Confirm quota failures prevent writes. Review audit counts without logging student details.
5. Test enrolled exam start/resume, grading snapshot privacy, retry consistency, deadline and proposed 30-second grace period. Confirm recording completion time stays fixed on replay while position updates.

## Verify migration history

In Project B SQL Editor, run supabase/checks/project-b-migrations.sql. Save the four names, statuses and versions. A recorded migration confirms a history entry only. Compare the actual schema separately. Investigate missing or repeated entries without replaying any migration. The app publishable key does not grant SQL Editor access.

On this cloud machine use NODE_USE_ENV_PROXY=1 with Node 24 for outbound HTTP calls. The restricted network must also permit the Project B hostname. Verify that Supabase responds before attempting synthetic logins.
