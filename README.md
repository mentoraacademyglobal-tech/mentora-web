# Mentora Academy LMS

Student and Manager are separate Next.js projects sharing Supabase. Start with the [M1 completion report](docs/M1-COMPLETION.md) and [progress](docs/PROGRESS.md). This recovery branch requires an existing staging schema. The included migration alone cannot create a new academy.

## Install

Use Node 24, npm 11 and Python 3. From the repository root run

```sh
set -e
for app in student manager; do
  (cd "$app" && npm ci && npx next typegen)
done
npm ci --prefix scripts --ignore-scripts
npm test --prefix scripts
```

If the home directory is read-only, set `export npm_config_cache=/workspace/.npm-cache` in Cloud before installing.

## Run locally

Follow [staging setup](docs/STAGING.md) first. Use separate terminals in the repository root.

```sh
npm run dev --prefix manager -- --hostname 127.0.0.1 --port 3000
```
```sh
NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3001 npm run dev --prefix student -- --hostname 127.0.0.1 --port 3001
```

Check each /login page, then use authorized synthetic staging accounts. Without staging, Manager alone supports a development preview using NEXT_PUBLIC_MENTORA_DEMO=1 on its command. Never set that flag for authenticated work.

See [tests](docs/TESTING.md), [audit](docs/AUDIT.md), [plan](docs/PLAN.md), [schema review](docs/SCHEMA-REVIEW.md) and [recovery](docs/BACKUP-RESTORE.md).
