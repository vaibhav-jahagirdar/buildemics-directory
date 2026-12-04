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

### Email and password

In Supabase Auth, enable the Email provider and keep **Confirm email** enabled. Configure a custom SMTP sender for external recipients. Set the **Confirm sign up** and **Reset password** email templates to display `{{ .Token }}` as a one-time code. Users enter the code on the sign-in screen they started from. Password recovery requires a new sign-in after the change.

## Verification

```bash
npm run typecheck
npm run build
npm run test:generation --workspace @buildemics/api
npm run test:e2e --workspace @buildemics/api
```

The integration suite uses a temporary PostgreSQL instance with pgvector. It uses local PostgreSQL binaries when the extension is installed and Docker otherwise. The Chromium run expects Google Chrome at `/usr/bin/google-chrome`; set `GENERATION_CHROME` to override the path. OAuth, object storage, and generation are simulated in the suite. To reproduce the live embedding benchmark, run `npm run demo:benchmark --workspace @buildemics/api` against a local database containing only the synthetic profiles. [Benchmark methodology](directory-benchmark.md)

## Deployment

### Azure backend and Vercel frontend

The Next.js site runs on Vercel. The API and worker run in Central US in the `buildemics-prod` resource group. The deployment uses Azure Container Apps and a private PostgreSQL 16 Flexible Server. [Live site](https://buildemics-directory-neon.vercel.app/) · [API readiness check](https://buildemics-api.livelyisland-6aeaf656.centralus.azurecontainerapps.io/readyz)

The [backend Dockerfile](../apps/api/Dockerfile) builds the Express API, pg-boss worker, and migration command into one image. Deploy the image to Azure Container Registry and use its digest for both Container Apps and the manual migration job.

| Azure workload | Command or entry point |
| --- | --- |
| API | Image default. Expose port `4000` over HTTPS. Use `/healthz` for liveness and `/readyz` for readiness. |
| Worker | `node apps/api/dist/src/workers/profile-generation.js`. Run one replica continuously with ingress disabled. |
| Migration job | `node apps/api/dist/scripts/migrate-db.js`. Use the database administrator for this job and supply the separate runtime password as `BUILDEMICS_RUNTIME_PGPASSWORD`. |

Keep PostgreSQL on a private subnet in the Container Apps virtual network. Allow `vector` in the server's `azure.extensions` settings, create the `buildemics` database, and run the migration job before starting the API and worker. The long-running services use `PGUSER=buildemics_app`, `PGSSLMODE=verify-full`, and `PGBOSS_CREATE_SCHEMA=false`. The migration job creates the queue schema and the worker initializes the queues on startup.

Vercel uses `apps/web` as the root directory and includes the shared workspace files outside that directory. The [Vercel build configuration](../apps/web/vercel.json) installs dependencies from the root lockfile. The Azure API's `APP_ORIGIN` matches the frontend origin. Supabase uses the same Site URL and allows `/api/auth/callback` and `/api/auth/platform/callback` on that origin.

```dotenv
API_ORIGIN=https://buildemics-api.livelyisland-6aeaf656.centralus.azurecontainerapps.io
PUBLIC_SITE_URL=https://buildemics-directory-neon.vercel.app
```

GitHub's [backend workflow](../.github/workflows/backend.yml) runs PostgreSQL integration tests on pull requests and matching pushes to `main`. A passing run on `main` uses a federated Azure identity to publish an image, run the migration job, then deploy the same image digest to the worker and API. It waits for both revisions and checks API readiness.

The [frontend workflow](../.github/workflows/frontend.yml) checks the Next.js production build. Vercel's GitHub integration builds and deploys production changes from `main` and builds previews for other branches.

### Other hosting

1. Provision PostgreSQL with pgvector, apply pending SQL migrations in order, and initialize pg-boss with `npm run db:queue`. Seed a fresh demo database if needed.
2. Build the npm workspaces from the repository root. Set the web service’s `API_ORIGIN` **before** building because Next.js uses it for the same-origin `/api/*` rewrite.
3. Start the web, API, and worker with `npm run start:web`, `npm run start:api`, and `npm run start:worker`. Expose Next.js over HTTPS. Keep Express and Postgres on the private network where supported, and keep the worker running as a separate process.
4. Set `PUBLIC_SITE_URL` and `APP_ORIGIN` to the same public HTTPS origin. Update the Supabase Site URL and student and staff callback allowlist. Verify a live signup, upload, AI draft, and publication on that host.
5. As a signed-out visitor, check a published profile, `/sitemap.xml`, `/robots.txt`, `/llms.txt`, and the Open Graph image. Revoke consent and repeat the checks. For submission, provide the public URL with a test login or open signup, repository access, the one-minute video, and the short next-steps note.

## Staff access

A new session initially has student access. Have the designated owner sign in and open `/platform`. Confirm the account’s email in Supabase Auth Users and copy its user UUID. Run the following from the backend image using the migration job’s PostgreSQL administrator connection.

```sh
node apps/api/dist/scripts/provision-platform-owner.js VERIFIED_SUPABASE_USER_UUID
```

The command provisions the first owner and can be rerun for that same account. PostgreSQL protects owner memberships from changes by the application’s database role.

| Platform permission | Owner | Admin | Student |
| --- | --- | --- | --- |
| View staff access, invite admins, cancel invitations, and revoke admins | Yes | | |
| Grant or remove the Buildemics Researcher badge | Yes | Yes | |
| Accept a valid invitation for the signed-in, verified email | | | Yes |

Invitations expire after seven days and can be used once. Staff sign in through Supabase. The badge records programme completion. Project contribution and artifact claims come from the profile materials and student review.
