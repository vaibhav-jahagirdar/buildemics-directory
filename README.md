# Buildemics Student Directory

An npm workspace with a Next.js frontend in `apps/web` and an Express API in `apps/api`. Both workspaces use strict TypeScript. The API uses `pg` for raw SQL. The web app starts with Inter and the Buildemics colour palette.

## Local setup

Use Node.js 22.12 or later. From the repository root:

```bash
npm ci
cp -n apps/api/.env.example apps/api/.env
docker compose --env-file apps/api/.env up -d --wait db
npm run db:check
```

Compose exposes PostgreSQL on local port `55432` to avoid conflicting with a PostgreSQL install on the default port. If you already run PostgreSQL locally, set the `PG*` values in `apps/api/.env` to match your existing database and skip the Docker command. The database and role must already exist. The Compose credentials initialise the database on first start with an empty volume.

Apply the schema once on a new database:

```bash
(set -a; source apps/api/.env; set +a; psql -w -v ON_ERROR_STOP=1 --single-transaction \
  -f apps/api/db/migrations/001_users.sql \
  -f apps/api/db/migrations/002_student_profiles.sql \
  -f apps/api/db/migrations/003_platform_access.sql \
  -f apps/api/db/migrations/004_profile_drafts.sql \
  -f apps/api/db/migrations/005_profile_generation_runs.sql \
  -f apps/api/db/migrations/006_generation_sources_and_checkpoints.sql \
  -f apps/api/db/migrations/007_profile_generation_refinements.sql \
  -f apps/api/db/migrations/008_student_directory_search.sql \
  -f apps/api/db/migrations/009_directory_card_preferences.sql \
  -f apps/api/db/migrations/010_public_discovery_index.sql \
  -f apps/api/db/migrations/011_research_showcase.sql \
  -f apps/api/db/migrations/012_research_directory_index.sql \
  -f apps/api/db/migrations/013_featured_work_details.sql)
```

On an existing database, pass only the migration files that have yet to be applied, in numeric order.

To connect with `psql` using the same settings:

```bash
(set -a; source apps/api/.env; set +a; psql)
```

Start the apps in separate terminals with `npm run dev:web` (port 3000) and `npm run dev:api` (port 4000 by default). Run `npm run typecheck` to check both workspaces. `npm run build` builds the Next.js app and compiles the Express API to `apps/api/dist`. After building, use `npm run start:web` and `npm run start:api` in separate terminals. The API accepts the same PostgreSQL variables from the host environment when you deploy it.

## Supabase Auth

1. Create a Supabase project and enable Google under **Authentication → Sign In / Providers**. In Google's OAuth client settings, add the callback URL shown by Supabase, usually `https://<project-ref>.supabase.co/auth/v1/callback`. Enter the Google client ID and secret in Supabase.
2. Under **Authentication → URL Configuration**, allow `http://localhost:3000/api/auth/callback` and `http://localhost:3000/api/auth/platform/callback`. For deployment, add both paths under `https://<public-app-host>` and use that origin as the Site URL. Keep email confirmation enabled.
3. In `apps/api/.env`, set `SUPABASE_URL` to your Supabase project URL and `SUPABASE_PUBLISHABLE_KEY` to its publishable key. Use `APP_ORIGIN=http://localhost:3000` locally and your public HTTPS origin on deployment. Keep the `PG*` values pointed at the Buildemics database.
4. Apply the schema above, then open `http://localhost:3000/sign-in` and choose **Continue with Google**.

Next.js forwards `/api/*` requests to Express on the same public origin. If Express runs elsewhere, set `API_ORIGIN` in the Next.js service's environment **before building** to its internal HTTP URL. Use `apps/web/.env.local` for a local override.

The web app uses a shared Axios client for browser API requests, TanStack Query for account data and mutations, and React Hook Form for the profile editor. Public profiles are fetched and rendered on the Next.js server.

The private `@buildemics/contracts` workspace in `shared/` defines the profile JSON exchanged by the web app and API. Import its declarations with `import type` from `@buildemics/contracts/profile`. Form values and input feedback live in the web app, and Express validates requests with Zod and enforces consent and publication rules.

Express accepts credentialed CORS requests from the configured `APP_ORIGIN`. Set it to the web app’s exact public origin, including its scheme and port when applicable. Keep browser calls on the Next.js `/api` proxy so OAuth and session cookies use the web app’s host.

Express owns the login, callback, session check, and sign-out routes. It uses the Supabase SDK with HTTP-only cookies. The first authenticated session check creates a row in the local `users` table with a unique Supabase user ID. Supabase stores the auth session and credentials. The Next.js frontend only calls the API.

On an authenticated request, the server-side Supabase SDK refreshes an expiring session when needed. Express writes the rotated HTTP-only cookies with `Set-Cookie` through the Next.js proxy, and the browser includes them on subsequent requests. An expired or revoked session with an invalid refresh token returns `401`, and the web app can prompt the student to sign in again.

The Express `auth` and `platform` modules each have a router, Zod validators, a controller, and a service. Routers register endpoints and middleware. Controllers validate HTTP inputs and call service functions. Services own the Supabase operations, authorization rules, and SQL. The Supabase middleware adapts HTTP cookies and attaches the verified identity to the request.

## API errors

Express adds an `X-Request-Id` header to each response. JSON errors contain `error` (a message suitable for display), `code` (a stable value for clients), and the same `requestId` as the header. Routes and services throw a typed `ApiError` for expected failures. The final middleware also handles request parsing, Zod failures, missing routes, PostgreSQL conflicts, and dependency failures. Unexpected errors return `INTERNAL_ERROR`. Server logs record the request ID for 5xx errors without dumping request bodies, tokens, or database details. OAuth callbacks still redirect back to the sign-in page when login fails.

Register async controllers with `asyncHandler` so thrown errors and rejected promises reach the shared error middleware. Use `withTransaction` for related SQL writes. Run every query in the callback through its supplied client. The helper commits on success, rolls back on failure, and releases the client. Keep unrelated network calls outside the transaction.

## Student profile schema

`user_profiles` belongs to `users`. `projects`, `profile_links`, and `profile_achievements` belong to a profile. `project_links` belong to a project and can reference its paper, poster, repository, or demo. Use `profile_achievements` for hackathon results, awards, certifications, and custom highlights.

After sign-in, open **My profile** at `/profile`. Save a private draft to preview the card and full profile. Opt into directory visibility and publish the reviewed draft to create `/students/<slug>`. Later saves change the draft only. **Publish changes** replaces the public copy. Turning off consent immediately unpublishes the page. Turning consent back on still requires publishing explicitly.

`student_profile_drafts` stores one private editor snapshot per account. Saving uses a revision check to prevent stale tabs from overwriting a newer draft. Publishing checks consent and the requested revision, then writes the normalised profile and its children in one transaction. Public profile reads use only the `public_student_*` views. The researcher badge can only be changed through the platform API or by a trusted database operator.

## Upload storage and Azure OpenAI

Set the integration variables listed in `apps/api/.env.example` in the API process environment. Run `npm run integrations:check --workspace @buildemics/api` to validate local configuration without contacting either provider. The API can start without these settings because the clients initialise on first use.

The R2 adapter reads and writes only object keys under `buildemics/private/uploads/<user-id>/<upload-id>`. Use a bucket with public access disabled for private documents. The Azure adapter uses the OpenAI SDK with the Azure `/openai/v1/` endpoint, supplies the Azure deployment name as the model, and sends `store: false`. The adapters are ready for the upload and draft-generation flow. They do not expose HTTP endpoints of their own.

## Background profile generation

Apply the application migrations, then initialise the library-managed schema with `npm run db:queue`. The setup uses the same `PG*` settings as Express and needs permission to create or upgrade the `pgboss` schema. Start the worker in a separate process with `npm run dev:worker`, or run `npm run start:worker` after building. Give it the existing R2 and Azure settings as well as the PostgreSQL settings.

On **My profile**, upload one optional resume and up to three supporting PDFs (5 MB each), paste text, or add up to eight links. The API writes the files privately to R2 and commits the source rows, run, and queue job together. Repeating the same request ID and inputs returns the same run. Each account can run one generation at a time and start up to five in 24 hours.

The worker verifies PDF hashes and extracts selectable text from up to twelve pages per file in isolated worker threads. It checkpoints the raw and cleaned extraction in PostgreSQL, and stores raw Azure response bytes before parsing. Retries reuse saved checkpoints. The generation prompt uses bounded, labelled materials with common contact details redacted. Both model calls request strict JSON schemas. Local checks validate the shape, match evidence excerpts against their sources, and keep only claims accepted by the evidence verifier. Links are treated as references and never fetched. This checks support in the supplied material without independently establishing authenticity.

The worker stores the private suggestion and completes the job in one transaction. The editor polls for progress and fills an untouched form or offers a deliberate replacement. Students can review each suggestion alongside the editor, give the AI revision guidance, and edit the text, links, and PDF notes. They can also replace or remove a PDF. Each rerun creates a new snapshot. Kept PDFs reuse their stored extraction, and every suggestion still needs explicit review, save, and publication. The worker attempts to delete source PDFs after completion. Set a two-day R2 lifecycle rule on the Buildemics upload prefix to cover abandoned objects. The worker expires stored text, model inputs, and raw responses after seven days while retaining the suggestion and evidence references. Removing material from a rerun excludes it from that run. Earlier snapshots follow the same expiration policy.

Azure stores generation responses so that subsequent requests with identical materials can use `previous_response_id`. On each turn the worker supplies the current instructions and schema, and verifies the output against the current sources in a separate stateless request. Changing materials starts a new chain. An unavailable previous response falls back to sending the current materials. Microsoft documents a default 30-day retention window for stored responses. [Azure OpenAI Responses API](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/how-to/responses)

Run `npm run test:generation --workspace @buildemics/api` to exercise uploads, retry checkpoints, and validation against temporary PostgreSQL and fake providers. The test uses local PostgreSQL binaries (set `PG_BIN` if needed). To include browser checks, set `GENERATION_PLAYWRIGHT_MODULE` to a Playwright module path and `GENERATION_CHROME` to a Chromium executable.

## Platform access

Staff sign in at `/platform` with Google. The same Supabase identity can have a student profile. A fresh sign-in has no platform permissions. Express checks `platform_memberships` on each protected operation. An admin can grant or remove the **Buildemics Researcher** badge by profile slug. An owner can also issue or cancel invitations and revoke admin access.

Provision owners through a trusted PostgreSQL operator connection. First have the designated person sign in and visit `/platform` so the local user row exists. Look up their exact Supabase user UUID in the Supabase dashboard, then run this in `psql`:

```sql
\set owner_supabase_id 'REPLACE_WITH_VERIFIED_SUPABASE_USER_UUID'
INSERT INTO platform_memberships (user_id, role)
SELECT id, 'owner' FROM users WHERE supabase_user_id = :'owner_supabase_id'::uuid
RETURNING user_id, role;
```

The command should return one row. Refresh `/platform` to open the owner's controls. Owner grants and removals are database operations. Owner accounts are excluded from the portal's admin revocation action.

To onboard an admin, enter their Google account email in the owner portal. Share the code and the `/platform` URL with them. The code is shown once, expires after seven days, and can be redeemed once by the matching verified Supabase email. Issuing a replacement cancels the earlier code. Redemption also requires the issuer to still be an owner. The app does not send invitations by email.

## Directory search

Open `/students` for the server-rendered directory. Anyone can search and filter by skill, subject, visible grade, or project title. The existing staff-controlled Buildemics Researcher badge appears on the card and profile. Matching badged students appear first, followed by the other matching profiles.

Students choose card skills and their order, show or hide education details on the card, and feature one public project or research item. The editor previews those changes immediately. Publishing the saved draft updates the directory. The same project appears in browse and search. To make school or grade private across the full profile and search, turn off that detail in Education and interests.

Migration 008 requires pgvector. The Compose image includes the extension on PostgreSQL 16 and uses the same data volume. For an external database, install pgvector or ask the provider to enable it before running the migration. Existing published profiles are indexed by the migration.

Set `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` to the deployment name of a `text-embedding-3-small` or `text-embedding-3-large` model in the Azure resource configured by the app. Both use 1,536 dimensions in this app. Restart the API and profile worker after setting it. The worker discovers published snapshots and dispatches embedding jobs through pg-boss. A student who publishes can appear in keyword results immediately. Directory searches fall back to keyword results during backfill or if the embedding service is unavailable. Use a new deployment name when changing embedding models so the worker replaces previous vectors.

The search document contains published fields and projects. Draft saves do not change search results. Publishing reuses an embedding when the input text matches the previous version. Withdrawing consent deletes the search document and invalidates any running job.

Run `npm run test:generation --workspace @buildemics/api` to check directory SSR, badge order, privacy filters, and PostgreSQL keyword and vector retrieval alongside the profile workflow. The tests use deterministic embedding vectors and an isolated pgvector database.

For a populated local demo, build the API and run `npm run demo:seed --workspace @buildemics/api`. The seed command is repeatable. `npm run demo:benchmark --workspace @buildemics/api` runs the labeled directory benchmark against an exclusively synthetic local corpus using live Azure embeddings. Run `npm run test:e2e --workspace @buildemics/api` for the Chromium flow. It uses Google Chrome at `/usr/bin/google-chrome` by default, with `GENERATION_CHROME` available to point to another executable. See [benchmark results](docs/directory-benchmark.md).

## Public discovery and citations

Set `PUBLIC_SITE_URL` in the web environment to the canonical public HTTPS origin, such as `https://directory.example.org`. The development server defaults to `http://localhost:3000`. Set that value explicitly to run a production build locally. Canonical links, `robots.txt`, and sitemap URLs all use this origin.

Each public profile renders its content and canonical URL on the server. Its JSON-LD describes a `ProfilePage` with a `Person` and any public projects. The crawler reads the same published profile data as a visitor. Private drafts, education fields with visibility disabled, and hidden work stay out of the markup. Public directory filters use `noindex, follow` so query variations can still link crawlers to profile pages.

- `/sitemap.xml` lists the home page, directory, and all published profiles. With more than 5,000 profiles it links to root-level sitemap files for bounded slug ranges.
- `/robots.txt` lets search crawlers reach public pages and points to the sitemap. It allows OpenAI's search crawler and disallows its training crawler. See [OpenAI's crawler documentation](https://developers.openai.com/api/docs/bots).
- `/llms.txt` provides directory and citation guidance with a small sample of current profiles. The sitemap lists the full directory. See the [llms.txt proposal](https://llmstxt.org/).

Public profiles include **Share** and **Copy link**. Supported browsers open their native share sheet. Other browsers copy the canonical link or display it for manual copying. Open Graph and large-card metadata point to a 1,200 × 630 PNG built from the latest published name, headline, badge, and the work visible on the student's card. When the published content changes, the metadata points to a new image URL. A withdrawn profile's image endpoint returns 404. Social platforms can retain images they have already cached.

The sitemap and llms.txt use fresh reads. Withdrawing consent removes the profile from their next response, and the profile page returns 404. Search engines update their copies on subsequent crawls. After deployment, verify the public URL and submit the sitemap in your search engine webmaster tools.

## Featured work showcase

The public profile showcases the project or research item selected in **Directory card settings**. Students can add or edit a research question, describe their own contribution, and mark supporting paper, poster, or code links public in the project form. AI suggestions include a research question only when source evidence supports it. New generations use the updated prompt and schema. Jobs queued under an older prompt keep their existing schema through completion. New AI-generated project links require a source excerpt containing the URL and a check of the link's type and relationship to the named project. AI-suggested links start private. The showcase uses the published profile, including the same featured work and card visibility choices. Cards lead with the published question or project title and show up to two public artifact types. The detailed showcase separates the student’s contribution, description or method, result or deliverable, and public links. The badge identifies programme completion. References are labeled separately from project artifacts. Saving edits updates the draft preview. Publishing applies those edits to the public page.

Search uses published research questions in both the keyword and embedding documents. Exact name, skill, subject, and project-title matches are ranked ahead of broader matches. The Buildemics badge takes priority within strong match groups and on the unfiltered directory. Migration 012 refreshes existing search documents. The worker regenerates embeddings for profiles whose search text changed.
