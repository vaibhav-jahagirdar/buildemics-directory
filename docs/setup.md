# Setup and deployment

## Local setup

Use Node.js 22.12 or later, npm, Docker Compose, and the PostgreSQL `psql` client. Run these commands from the repository root.

```bash
npm ci
cp -n apps/api/.env.example apps/api/.env
cp -n apps/web/.env.example apps/web/.env.local
docker compose --env-file apps/api/.env up -d --wait db
npm run db:check
```

Compose provides PostgreSQL 16 with pgvector on local port `55432`. For an existing database, set the `PG*` variables in `apps/api/.env` and make sure the `vector` extension is available.

Apply the SQL files to a fresh database. For a database with an existing schema, pass only the pending migrations in numeric order.

```bash
(
  set -a
  source apps/api/.env
  set +a
  migration_args=()
  for file in apps/api/db/migrations/*.sql; do migration_args+=(-f "$file"); done
  psql -w -v ON_ERROR_STOP=1 --single-transaction "${migration_args[@]}"
)
npm run db:queue
npm run build --workspace @buildemics/api
npm run demo:seed --workspace @buildemics/api
```

Start `npm run dev:web` and `npm run dev:api` in separate terminals. Open [the local directory](http://localhost:3000/students). The seed script publishes 28 synthetic profiles, including Anika’s featured research. Browsing and keyword search work with only PostgreSQL configured.

## Enable student sign-in and AI

| Service | Configuration |
| --- | --- |
| Web | In `apps/web/.env.local` using the [web environment template](../apps/web/.env.example), set `API_ORIGIN` to the Express URL and `PUBLIC_SITE_URL` to the canonical browser origin. |
| API and worker | Use [`apps/api/.env.example`](../apps/api/.env.example) for PostgreSQL, Supabase, R2, and Azure settings. Set `APP_ORIGIN` to the same browser origin as `PUBLIC_SITE_URL`. |
| Supabase | Set the project URL and publishable key in the API environment. Enable Google with a web OAuth client. The Google client’s redirect URI is the Supabase callback, typically `https://<project-ref>.supabase.co/auth/v1/callback`. Put the Google client secret in the Supabase provider configuration. |
| Supabase redirect URLs | Allow `http://localhost:3000/api/auth/callback` and `http://localhost:3000/api/auth/platform/callback`. Use the corresponding HTTPS URLs for deployment. |
| R2 | Use a private bucket. The worker attempts to delete PDFs after processing. Configure a two-day lifecycle rule on `buildemics/private/uploads/` to clean up abandoned uploads. |
| Azure OpenAI | Use the `/openai/v1/` endpoint and set the generation deployment. Set `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` for semantic search. Search continues in keyword mode during backfill or provider failures. |

Start `npm run dev:worker` in a third terminal. It needs the same PostgreSQL, R2, and Azure settings as the API. Test the full flow from `/sign-in` once Google OAuth is enabled. `npm run integrations:check --workspace @buildemics/api` validates the local R2 and Azure configuration format without contacting the providers.

## Verification

```bash
npm run typecheck
npm run build
npm run test:generation --workspace @buildemics/api
npm run test:e2e --workspace @buildemics/api
```

The integration suite uses a temporary PostgreSQL instance with pgvector. It uses local PostgreSQL binaries when the extension is installed and Docker otherwise. The Chromium run expects Google Chrome at `/usr/bin/google-chrome`; set `GENERATION_CHROME` to override the path. OAuth, object storage, and generation are simulated in the suite. To reproduce the live embedding benchmark, run `npm run demo:benchmark --workspace @buildemics/api` against a local database containing only the synthetic profiles. [Benchmark methodology](directory-benchmark.md)

## Deployment

1. Provision PostgreSQL with pgvector, apply pending SQL migrations in order, and initialize pg-boss with `npm run db:queue`. Seed a fresh demo database if needed.
2. Build the npm workspaces from the repository root. Set the web service’s `API_ORIGIN` **before** building because Next.js uses it for the same-origin `/api/*` rewrite.
3. Start the web, API, and worker with `npm run start:web`, `npm run start:api`, and `npm run start:worker`. Expose Next.js over HTTPS. Keep Express and Postgres on the private network where supported, and keep the worker running as a separate process.
4. Set `PUBLIC_SITE_URL` and `APP_ORIGIN` to the same public HTTPS origin. Update the Supabase Site URL and student and staff callback allowlist. Verify a live signup, upload, AI draft, and publication on that host.
5. As a signed-out visitor, check a published profile, `/sitemap.xml`, `/robots.txt`, `/llms.txt`, and the Open Graph image. Revoke consent and repeat the checks. For submission, provide the public URL with a test login or open signup, repository access, the one-minute video, and the short next-steps note.

## Staff access

A new Google session initially has student access. To provision a platform owner, have the designated person sign in and visit `/platform`, then use their verified Supabase user ID with a trusted PostgreSQL connection.

```sql
\set owner_supabase_id 'REPLACE_WITH_VERIFIED_SUPABASE_USER_UUID'
INSERT INTO platform_memberships (user_id, role)
SELECT id, 'owner' FROM users WHERE supabase_user_id = :'owner_supabase_id'::uuid
RETURNING user_id;
```

The owner can invite admins by verified Google email. Staff can grant or remove the Buildemics Researcher badge by profile slug. The badge records programme completion. Project contribution and artifact claims come from the profile materials and student review.
