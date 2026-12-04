# Buildemics Student Directory

Explore what students investigated and built. Students turn a résumé or project material into an editable profile, choose what to share, and publish a page that visitors can browse, search, and cite.

## Start here

| I want to… | Where to go |
| --- | --- |
| Watch the narrated product demo | [Final walkthrough (68 seconds)](output/demo-review/buildemics-final-walkthrough.mp4) |
| Review the assignment in about a minute | [Reviewer guide](docs/reviewer-guide.md) |
| See how signup, AI generation, and publishing work | [Visual workflows](docs/workflows.md) |
| Run the app or prepare a deployment | [Setup and deployment](docs/setup.md) |
| Inspect the semantic-search results | [Directory benchmark](docs/directory-benchmark.md) |

**Live on Vercel and Azure.** The directory includes nine labeled fictional samples. The hosted email sign-in, AI draft, publication, and withdrawal flow was verified. The live API uses private Azure PostgreSQL, and the Azure worker runs profile generation and embedding jobs. The Chromium suite also covers the end-to-end flow with simulated external providers. [Live directory](https://buildemics-directory-neon.vercel.app/students)

## Assignment coverage

| Brief | What to review |
| --- | --- |
| Sign in, create a profile, and control consent | The Google/Supabase flow opens the private editor. Saving a draft and publishing are separate actions. Turning consent off removes the profile. |
| Turn uploads into an editable profile | Submit a résumé PDF, supporting PDFs, pasted notes, or links. Review and refine the AI suggestion before saving. |
| Browse and open student profiles | `/students` is a server-rendered directory with linked cards and filters for skill, subject, visible grade, and project title. |
| Feature Buildemics students | Staff grant the visible **Buildemics Researcher** badge for programme completion. Badged students appear first on browse. Search qualifies matches before applying badge priority within strong groups. |
| Make profiles readable and citable | Public pages have stable URLs, canonical tags, and `ProfilePage` / `Person` JSON-LD. `/sitemap.xml` lists published profiles, and `/robots.txt` and `/llms.txt` help crawlers find them. |
| Apply the brand and support mobile | Inter, the Buildemics palette, responsive cards, and a live card preview in the editor. |
| Deploy on a public URL | Next.js runs on Vercel and uses the Azure API. [Live site](https://buildemics-directory-neon.vercel.app/) · [Deployment setup](docs/setup.md#deployment) |

The optional work includes **hybrid semantic search**, field and card visibility controls, synthetic demo profiles, and **Share / Copy link** with a branded Open Graph image. The featured-work showcase highlights the research question, the student’s contribution, the method, the result, and public artifacts.

## Repository map

| Path | Responsibility |
| --- | --- |
| [`apps/web`](apps/web) | Next.js editor, server-rendered directory, profile and crawler routes |
| [`apps/api/src/profiles`](apps/api/src/profiles) | Private revisions, consent, transaction-backed publish, and public profile reads |
| [`apps/api/src/generation`](apps/api/src/generation) | Uploads, pg-boss jobs, checkpoints, evidence checks, and draft refinement |
| [`apps/api/src/directory`](apps/api/src/directory) | Keyword and vector ranking, filters, embedding worker, and discovery queries |
| [`apps/api/src/platform`](apps/api/src/platform) | Staff permissions, invitations, and badge management |
| [`apps/api/db/migrations`](apps/api/db/migrations) · [`shared`](shared) | PostgreSQL schema and shared TypeScript contracts |

## Verify locally

Run `npm run build` for the production build. With PostgreSQL client tools and Docker available, run `npm run test:generation --workspace @buildemics/api` for integration tests in an isolated pgvector database. For the Chromium walkthrough, run `npm run test:e2e --workspace @buildemics/api`. [Setup and test prerequisites](docs/setup.md#verification)
