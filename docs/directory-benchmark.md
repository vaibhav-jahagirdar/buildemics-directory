# Buildemics directory benchmark

The local PostgreSQL database contains 28 synthetic student profiles with public work, grades, and skills. The benchmark used 34 hand-labeled queries and the configured Azure `text-embedding-3-large` deployment at 1,536 dimensions. It ran the same SQL and badge ordering as the directory. Each embedding was generated once and shared by the two modes that use it.

| Search mode | Relevant result at #1 | Relevant result in top 3 | nDCG@5 | Empty on no-match queries | Local retrieval p50 / p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Keyword | 16 / 29 | 21 / 29 | 0.678 | 5 / 5 | 7.5 / 20.6 ms |
| Vector | 21 / 29 | 22 / 29 | 0.746 | 5 / 5 | 8.3 / 16.6 ms |
| Hybrid | 20 / 29 | 27 / 29 | 0.829 | 5 / 5 | 9.4 / 18.3 ms |

The relevance columns use the 29 queries with at least one judged match. nDCG@5 gives more credit to matches nearer the top of the list. The local retrieval timings include the app’s SQL round trip and exclude the Azure call. Uncached Azure query embeddings took 235.8 ms at p50 and 359.9 ms at p95. A second run reproduced the rankings. Its hybrid retrieval p95 was 18.4 ms and its Azure embedding p95 was 904.1 ms.

Hybrid matched 15 of 16 paraphrases in the top three, compared with 9 for keyword and 14 for vector. Vector returned a relevant first result on 14 of 16 paraphrases, compared with 8 for hybrid. In the hybrid results, **“Archival research”** missed the expected profile in the top three. Partial matches to “research” qualified for featured-first ordering and pushed the student with the exact skill down. **“Identify a step-free way into public green space”** also missed the judged profile in the top three.

These figures describe the synthetic demo corpus and its labels. Production relevance and latency will depend on the profiles, queries, traffic, and deployment.

## Research showcase ranking update

The rerun used the same 34 queries and 28 demo profiles, with the published showcase content included in the search documents. Search ranks exact names and exact skills, subjects, or project titles above broader matches. The badge takes priority within strong match groups. A partial multiword match needs at least two informative terms.

| Search mode | Relevant result at #1 | Relevant result in top 3 | nDCG@5 | Empty on no-match queries | Local retrieval p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Keyword | 19 / 29 | 19 / 29 | 0.647 | 5 / 5 | 15.3 ms |
| Vector | 21 / 29 | 22 / 29 | 0.746 | 5 / 5 | 14.1 ms |
| Hybrid | 28 / 29 | 28 / 29 | 0.957 | 5 / 5 | 14.8 ms |

“Archival research” and the tree-shade paraphrase both returned the intended profile first. Hybrid found relevant first results on 15 of 16 paraphrases, up from 8. The step-free parks paraphrase is still a miss. Keyword-only top-three coverage fell from 21 to 19 when weak matches were removed. Uncached Azure embedding latency was 1,014 ms at p95 on this rerun and is excluded from the local retrieval times.

## Reproduce

Run the benchmark against a local Buildemics database containing synthetic demo profiles only. The seed script creates those profiles through the normal draft and publication services, and the benchmark waits for the directory worker to index them. Use the configured Azure embedding deployment.

```bash
npm run build --workspace @buildemics/api
npm run demo:seed --workspace @buildemics/api
npm run demo:benchmark --workspace @buildemics/api
npm run test:e2e --workspace @buildemics/api
```

The browser suite uses Chrome and an isolated pgvector database. It simulates Google/Supabase OAuth, R2, and profile-generation providers while running the real Next.js pages, Express routes, worker, and PostgreSQL. The directory benchmark calls Azure embeddings live.
