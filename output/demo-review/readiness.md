# Buildemics demo and submission readiness

Tested December 4, 2026 IST. Rainy Jain confirmed by email on December 2 that Vaibhav’s individual submission deadline is December 4, 2026, at 11:59 p.m. IST.

## Final hosted verification

- **Student flow passed.** The deployed app accepted the résumé, project PDF, notes, and links in 2.0 seconds. An identical request ID returned the same run. Azure produced a reviewed draft in 41.2 seconds with the full research project, question, contribution, result, and correctly typed private artifact links. A separate run used in the walkthrough generated in 43.5 seconds. The synthetic student signed in, saved the draft, opted in, and published. A signed-out visitor opened the card and copied the URL.
- **Withdrawal passed.** After turning consent off, the published HTML, public API, and share image returned 404. The sitemap and llms.txt no longer included the URL. The nine clearly labeled public sample profiles remain.
- **Crawler checks passed.** All nine profiles appear in the server-rendered directory, sitemap, and llms.txt. Requests identifying as OAI-SearchBot, ChatGPT-User, Googlebot, or PerplexityBot received server-rendered research text, a canonical URL, and a Person inside ProfilePage JSON-LD. robots.txt excludes the API and declares the sitemap. These checks establish public crawler access. They do not establish that an external assistant has indexed or cited the page.
- **Search, share, and responsive design passed.** Live semantic paraphrase, skill, subject/grade, and project queries returned the expected samples. The Open Graph image measured 1200×630. Chrome showed nine cards in Inter without horizontal overflow at 390, 768, and 1366 px.
- **Staff badge assignment is pending on the live site.** The permission and ordering tests passed in CI. The fictional public samples remain unbadged. Testing a live staff change requires the verified production owner account.
- **Submission access is pending.** The repository is private. The GitHub access check showed one collaborator and no pending invitations, so reviewer access is unverified. Grant the reviewer repository access and provide a viewable video link or attach the MP4 with the submission.

[Captioned 60-second walkthrough](buildemics-walkthrough.mp4) · [Submission packet](submission-package.md) · [Live crawler results](live-crawler-results.json) · [Fresh live API test](post-deploy-api-results.json) · [Hosted walkthrough results](live-walkthrough-results.json)

## Generation fix retest

The revised generation pipeline met the repeatability benchmark with three passing runs on each of two synthetic fixtures. It used real Azure responses and the production parsing and verification logic. Completed attempts took 29–43 seconds. Two provider timeouts passed on retry. The deployed baseline results below document the issue before the change. See [the benchmark](generation-benchmark.md) and [the per-run results](generation-benchmark-results.json).

## Hosted API results

| Brief requirement | What happened |
| --- | --- |
| Login and private profile | Email/password login returned 204. The profile API returned the saved draft and confirmed consent was off. Anonymous access to the draft returned 401. |
| Upload and editable AI draft | Both PDFs, a text note, and two links were accepted in 2.0 seconds. Reposting the same request ID returned the same run. The direct API run finished in 41.3 seconds. |
| Explicit consent | Publishing before consent returned 409. Opting in and then publishing returned 200. |
| Public directory and discovery | Anonymous name search found the test student. The public HTML contained Person JSON-LD and the sitemap listed the URL. Robots and llms.txt each returned 200. |
| Field privacy and sharing | The school and fictional email were absent from the public HTML. The Open Graph endpoint served a PNG. An earlier browser check also verified Copy link. |
| Withdrawal | Opting out returned 200. The public profile API, rendered page, and Open Graph image then returned 404. The earlier browser run verified removal from the sitemap and directory. |
| Badge | Anonymous staff requests returned 401. The synthetic student authenticated but had no staff membership. Local tests passed badge permissions and featured-first ordering. Live badge assignment and ordering with a staff account remain unverified. |
| Brand and mobile | An earlier Chrome check rendered the directory in Inter with a search form and no horizontal overflow at 390 px and 1,366 px. |
| Hosted upload size | Authenticated transport probes at 4 MiB and 4.8 MiB reached application validation and correctly returned 400 for deliberately invalid metadata. Unauthenticated near-limit probes got a Vercel 502. Successful generation with a valid maximum-size bundle remains untested. |

The public directory endpoint handled 10/10 sequential browse requests. Median elapsed time was 413 ms, with a 317–936 ms range. Those requests measured an empty directory from one client. A separate concurrent batch saw intermittent fetch failures on public routes, which passed on retry.

## AI benchmark on the synthetic packet

Both runs used Nila Sen's fictional résumé, project PDF, notes, draft poster link, and third-party reference.

| Expected | First live run, 86.3 s | API rerun, 41.3 s |
| --- | --- | --- |
| Student name, grade, school | Correct | Correct |
| Named project and research question | Missing | Correct |
| Student contribution separate from the team result | Headline captured data cleaning and charting. The project fields were empty. | Separated the student's contribution from the 2.4 °C team result. |
| Poster and external reference labeled distinctly | Both fell back to private general links. | Correctly typed within the project. Both also appeared as duplicate private general links. |
| Unsupported publication or badge | Neither was invented. | Neither was invented. |

The project was retained on **one of two runs**. This is a repeatability check on one fixture, with two observations. The project used for the publication tests was restored and saved by hand.

## Search benchmark

A fresh local PostgreSQL and pgvector database held 28 labeled synthetic profiles. The benchmark used the real search SQL and live Azure embeddings. A first attempt hit an embedding timeout. The retry completed all 34 queries.

| Mode | Relevant at #1 | Relevant in top 3 | nDCG@5 | Correctly empty | Local SQL p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Keyword | 19 / 29 | 19 / 29 | 0.647 | 5 / 5 | 9.3 ms |
| Vector | 21 / 29 | 22 / 29 | 0.746 | 5 / 5 | 10.2 ms |
| Hybrid | 28 / 29 | 28 / 29 | 0.957 | 5 / 5 | 9.7 ms |

Azure embedding latency was 372.8 ms at p95 on the completed run. Hybrid missed “Identify a step-free way into public green space.”
