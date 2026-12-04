# Visual workflows

![Student directory workflow from private source upload and AI drafting through consent, publishing, hybrid search and staff badge management.](student-directory-workflow.png)

## Student to public directory

```mermaid
flowchart LR
    signin["Google sign-in via Supabase"] --> draft["Private profile editor"]
    draft --> materials["Add PDF, text, or links"]
    materials --> suggestion["Receive AI suggestion"]
    suggestion --> review["Review, refine, or edit"]
    review --> save["Save private draft"]
    save --> publish{"Publish with consent?"}
    publish -->|Yes| directory["Public card and profile URL"]
    publish -->|Keep editing| draft
    directory --> revoke["Student withdraws consent"]
    revoke --> removed["Profile returns 404 and leaves search"]
```

The editor tracks a draft revision and requires consent at publish time. Publishing copies the reviewed data into public tables in one transaction. The student controls the featured work and what appears on the card.

## PDF upload to editable suggestion

```mermaid
flowchart TD
    upload["Express accepts materials"] --> store["Private PDFs in R2"]
    upload --> queue["PostgreSQL generation run and pg-boss job"]
    store --> extract["Worker checks file hash and extracts text"]
    queue --> extract
    extract --> checkpoint["Save extraction checkpoint"]
    checkpoint --> model["Azure creates a structured suggestion"]
    model --> evidence["Save raw response and check cited source excerpts"]
    evidence --> verifier["Azure checks claim support and artifact attribution"]
    verifier --> review["Private suggestion for student review"]
    review -->|Same sources| followup["New guidance with previous response ID"]
    followup --> model
    review -->|Changed sources| fresh["Build fresh model context"]
    fresh --> model
```

Each rerun records a new materials snapshot. A retry reuses completed extraction and model checkpoints. The verifier receives the named project and surrounding source text for project claims. The student decides what to publish.

## Publication to search and crawlers

```mermaid
flowchart LR
    publish["Publish reviewed draft"] --> publicData["Published profile and public work"]
    publicData --> ssr["Next.js renders public profile and card"]
    ssr --> discovery["Canonical URL, JSON-LD, share metadata"]
    publicData --> sitemap["Sitemap and llms.txt"]
    publicData --> keywords["Update PostgreSQL keyword document"]
    keywords --> worker["Worker builds or refreshes Azure embedding"]
    keywords --> ranking["Hybrid ranking and public filters"]
    worker --> ranking
    ranking --> directory["Server-rendered directory results"]
```

Keyword search is available while embeddings are built. Exact matches outrank broad matches in search. Browse places Buildemics Researchers first, and qualifying search matches get badge priority within strong match groups. Withdrawal removes the search document and removes the profile from subsequent discovery responses.
