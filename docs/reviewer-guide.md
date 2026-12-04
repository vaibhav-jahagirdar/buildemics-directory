# Reviewer guide

Open the live directory and choose **Anika Mehta (Sample)**. The profile shows a featured research question, the student's contribution, and the public dataset she used. Browse without an account, or choose Student sign-in to try the editor with Google or email. [Live directory](https://buildemics-directory-neon.vercel.app/students) · [Sample profile](https://buildemics-directory-neon.vercel.app/students/anika-mehta-sample-3cee69998b) · [Local setup](setup.md#local-setup)

## One-minute walkthrough

| Time | What to try | What to look for |
| --- | --- | --- |
| 0–10 s | Open `/students`. Search **“Who investigated whether shade from trees keeps city streets cooler?”** and open Anika’s card. | The card leads with the question. The profile shows what the student personally did. On the unfiltered directory, Yash Pillai (Sample) demonstrates the Buildemics Researcher badge and featured-first ordering using fictional data. |
| 10–20 s | Choose **Student sign-in**, then **Continue with Google**. Open **My profile** and enable directory consent. | Consent grants permission to publish. The directory entry appears after the explicit publish step. |
| 20–35 s | Add [the synthetic résumé](../apps/api/test/fixtures/student-resume.pdf) and paste a sentence about the project. Choose **Generate draft**. | The editor reports progress and makes the suggestion available for review. For a recorded walkthrough, prepare a completed result before recording or cut the wait. |
| 35–50 s | Review the suggestion, correct a field, pick the work to feature, then **Save draft** and **Publish profile**. | The card preview follows the student’s choices. The published page reflects the saved revision. |
| 50–60 s | Open the profile in a signed-out window and use **Share** or **Copy link**. | The public URL works without a session and carries an Open Graph preview. |

For a quick privacy check, turn consent off after publishing and refresh the profile in the signed-out window. The app returns **404**, and the profile disappears from search, the sitemap, and the share-image endpoint.

## What to inspect

- **AI quality.** Try a question, a method, and a team result with a clearly stated personal contribution. The app checks citations against the supplied material and evaluates whether the excerpts support the claims. Suggested project links require evidence tying the URL to the named work and start private. Scanned PDFs need pasted text because the parser extracts selectable text.
- **Crawler access.** View the public profile’s source and look for the canonical URL and `application/ld+json`. Open `/sitemap.xml`, `/robots.txt`, and `/llms.txt`. Bot discovery and citation on a public domain require a deployed site and an external crawl.
- **Search.** Try an exact skill such as **Archival research** or a paraphrase about tree shade. Hybrid search ranked a relevant profile first on **28 of 29** positive demo queries. The benchmark uses synthetic profiles and reports the remaining miss. [Benchmark results](directory-benchmark.md)
- **Implementation.** Follow the [visual workflows](workflows.md) or run the [local verification commands](setup.md#verification). The Chromium suite simulates the external signup and generation providers. The directory benchmark uses live Azure embeddings.

## With one more week

I’d show the supporting excerpt beside each AI-filled field in the private editor so students can see why it appeared and correct attribution. I’d evaluate the flow on scanned PDFs and multi-author research examples, then use the failures to improve extraction and review.
