# Research draft repeatability benchmark

The deployed baseline kept the central research project in one of two attempts using the same synthetic packet. One attempt took 86.3 seconds and contained no projects. The other took 41.3 seconds and retained the project, with both project links duplicated as general profile links.

This local harness calls the real Azure deployment. It uses the production PDF parser, generation schema, evidence validator, semantic verifier and final draft filtering. It invokes those stages directly so the benchmark isolates content quality from hosting, login, storage and queue latency.

Each round uses two fixtures:

- **Nila Sen.** A résumé and a two-column supporting PDF, plus notes, a draft poster and a third-party reference.
- **Aarav Rao.** Copied planning notes with uneven formatting, a draft handout and a public map used as a reference. His teammates collected readings. Aarav mapped the crossings and built the route comparison.

A passing response must retain the student identity, project, question, method and individual contribution. It must keep the team finding separate, label the artifact as a draft, classify the third-party URL as a reference, avoid duplicate general links and avoid unsupported publication or badge claims. School, grade, and links should start private. The milestone is **three passing runs per fixture**, with no failed checks.

## Reproduce

From the repository root with the Azure generation env configured:

```bash
npm run build --workspace @buildemics/api
node --env-file=apps/api/.env output/demo-review/benchmark-generation.mjs
```

`DEMO_GENERATION_ATTEMPTS` controls repetitions per fixture. The script exits nonzero if a check fails. Its JSON includes the proposed project, the verifier decisions and the final draft for diagnosis.

## Result

The final build passed **6 of 6 completed runs** across the two fixtures. All six preserved the project, question, method, student contribution, team finding, draft status, and reference type. The runs took **29.3–42.8 seconds**. Two additional attempts timed out at the Azure provider and are retained separately in the results. Their replacements used the same inputs and criteria.

An initial revision preserved projects in all six runs but sometimes omitted a supported finding. Another iteration exposed inconsistent classification of third-party reference links. The final revision can attach source excerpts for literal project claims and URLs when the model's citation is insufficient. It still sends those claims to the verifier. A link already kept in a verified project is no longer repeated as a general profile link.

The repository's end-to-end suite also passed, including cases for exact title recovery, unsupported near-matches, standalone links, and independent verification. The sample is small and measures two specific workflows.

Commit `31b26d9` was deployed successfully. Azure reported the API and worker ready on the same new image. The Azure readiness endpoint and hosted directory API responded successfully. A new authenticated hosted upload was outside this retest.
