# ExamLens AI engineering report

## Delivered

ExamLens AI runs as a Next.js web service and a persistent Node.js worker. It supports email accounts, scoped examination workspaces, private uploads, source-page review, evidence-backed priorities, practice papers, revision schedules and chronological evaluation. A synthetic Operating Systems workspace is available to guests. The project includes an application screenshot set, deployment configuration and hackathon materials.

The development stack is Next.js 16.5.3, React 19, strict TypeScript, Tailwind CSS, Better Auth, MongoDB, Mongoose, PDF.js, Tesseract.js, Zod, Recharts, Vitest and Playwright. The browser app exposes a loopback production build during local verification.

## Data and indexing

| Collections | Data and indexes |
| --- | --- |
| `users`, `accounts`, `sessions` | Unique email, provider/account and session-token indexes. User lookups and session expiry. |
| `workspaces`, `documents` | Owner and workspace indexes, cursor pagination and workspace-scoped unique SHA-256 hashes. Document kind, year and session lookup. |
| `examFiles.files`, `examFiles.chunks`, `documentPages` | GridFS binaries and independently bounded pages. File records identify both owner and workspace. Unique page per document. |
| `examinationPapers`, `questions`, `syllabuses`, `semanticGroups` | Paper/session lookup, stable question source keys, topic and semantic group indexes, bounded syllabus versions and groups. |
| `analysisJobs` | Partial unique index on active work per workspace. Scheduling and lease indexes. Atomic claim, renewal, cancellation and abandoned-job recovery. |
| `analysisResults`, `mockExaminations`, `revisionPlans`, `bookmarks`, `backtestRuns` | Versioned results, unique job artifacts, scoped history and per-question preparation state. |
| `aiUsageRecords`, `aiResponseCache`, `rateLimits`, `mutationLimits` | Scoped deduplication and provider usage. TTL for short-lived data. |

MongoDB uses pooled connections and is the only application database. The worker checkpoints extracted pages, validates documents in bounded batches, saves results idempotently by job ID and fences job ownership by worker and attempt. A source revision guards against publishing an artifact calculated from a changed workspace. The current design supports standalone MongoDB, so cascading deletion is implemented explicitly rather than relying on transactions. It removes GridFS chunks, source evidence, current derived records, cached AI data and progress associated with the deleted scope.

## Adaption integration

| Endpoint | Actual usage |
| --- | --- |
| `GET https://api.prod.adaptionlabs.ai/api/v1/models` | Authenticated discovery for the smoke test. |
| `POST https://api.prod.adaptionlabs.ai/api/v1/responses` | Extraction, syllabus interpretation, concept classification, semantic grouping, academic explanations, mock questions and revision guidance. |

The default is `gemma-4-31b-it`. It returned a valid academic JSON response from the live API. During model qualification, `gemma-4-26b-a4b-it` and `qwen3.5-397b` also returned completed responses. The initial low-token Qwen probe was truncated. Gemma 31B completed the structured smoke test with 40 input tokens, 34 output tokens and provider-reported cost of approximately US$0.000015.

The application uses direct server REST requests with bearer credentials, separate task instructions and academic content, no tools, `store: false`, bounded context and output, timeouts, cancellation, a bounded validation repair, jittered retries, scoped response caching, per-job and daily per-account call limits. Models, limits and rates are configurable or provider-controlled. At the documented illustrative 0.09 input and 0.34 output credits per million tokens for this model, 100,000 input and 25,000 output tokens would be about 0.0175 credits before provider adjustments. Hosting and MongoDB costs depend on the deployment. [Model rates and context](https://docs.adaptionlabs.ai/inference-stacks/models/), [Responses API contract](https://docs.adaptionlabs.ai/api/resources/responses/methods/create)

## Validation results

The demo uses six synthetic exam papers, a syllabus effective in 2018 and four held-out years (2021, 2022, 2024 and 2025). Each fold freezes Top K selections from prior years before scoring against the held-out paper. Duplicate and near-duplicate holdouts are excluded. In a separate three-year synthetic browser journey with live Adaption inference, all four methods found both eligible topics at K=2 in the single fold, yielding 100% precision, recall, marks coverage and hit rate. That small fixture verifies data flow and evaluation, with no ability to distinguish the methods.

| Method | Precision@5 | Recall@5 | Marks-weighted coverage | Fold hit rate |
| --- | ---: | ---: | ---: | ---: |
| Hybrid | 85.0% | 66.1% | 67.1% | 100% |
| Frequency-only | 70.0% | 54.8% | 60.1% | 100% |
| Recency-only | 80.0% | 62.5% | 67.1% | 100% |
| Seeded random | 65.0% | 50.0% | 46.1% | 100% |

This is synthetic evaluation. The hybrid matched recency-only marks coverage, despite differing Top K precision and recall. Historical evaluation approximates what a student could have known as of a prior year. Effective syllabus dates and independent paper sourcing improve that approximation.

## Verification

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Pass |
| `pnpm test` | 47 passing tests over statistical scoring, mock structure, mocked Adaption transport, PDF/OCR and real MongoDB persistence |
| `pnpm build` | Pass |
| Production Playwright, fixture inference | Two passing tests covering the signed-in student workflow and public mobile demo |
| Authenticated Adaption smoke | Pass |
| Production Playwright, real Adaption inference | Passed against synthetic inputs with `gemma-4-31b-it` |
| Responsive demo inspection | Eight views checked at 320, 390, 768 and 1440 CSS pixels |
| Printable mock | Browser-generated one-page PDF checked on the synthetic demo |
| Docker Compose configuration | Default and local profiles validated |
| Container build and startup | Docker daemon unavailable on the verification machine |

The fixture browser journey completed in approximately 16 seconds on the local test machine, including uploads and durable worker jobs. The same journey took about a minute with live Adaption inference. Both covered cross-owner denial, same-origin request enforcement, source review, reopening persisted results and deletion. Timings vary with provider latency, document size and OCR.

## Security and evidence limits

- Private access requires a Better Auth session. Workspace, document and question lookups verify ownership. MongoDB query operators are constructed on the server from validated fields.
- Document bytes, content signatures, page counts, embedded text, OCR dimensions, inference context and request counts are bounded. Academic prompts treat source material as untrusted text. The model cannot call tools, access configuration or issue database queries.
- Relevant document content is transmitted to Adaption when inference is requested. Adaption's privacy policy governs provider-side handling. The API storage setting does not constitute a separate data-retention guarantee. [Adaption privacy policy](https://adaptionlabs.ai/privacy-policy), [Response storage documentation](https://docs.adaptionlabs.ai/inference-stacks/generate-a-model-response/)
- Optional-question weighting requires an explicit attempt rule. Missing or ambiguous marks are flagged and limit statistical evidence. Source layout, page continuations, complex notation and English OCR can require manual review.
- Generated practice paper validation verifies question count, type, referenced syllabus membership, duplicates and attempted marks. Academic correctness still requires judgment. Inline PDF rendering, DOCX ingestion, separate practice variants inside Important Questions and measured accuracy on licensed real examination papers are future work.
- Google OAuth is optional and has not been exercised against live credentials. Adaptive Data and AutoScientist were reviewed as potential follow-up work. No training jobs were submitted.

## Deployment and submission

The [public Railway deployment](https://examlens-web-production.up.railway.app) passed both Playwright checks. The authenticated journey used live Adaption and synthetic PDFs to verify upload, extraction, evidence review, analysis, mock generation, planning, backtesting, reopening and deletion. Railway logs confirmed that the separate worker completed the jobs, and the MongoDB service had no public TCP proxy. The full browser run took about two minutes.

The local web service, worker and MongoDB can be started independently. The container targets put the web process and worker on separate runtimes and keep the MongoDB volume persistent. See [DEPLOYMENT.md](DEPLOYMENT.md) for exact environment, database and ingress instructions.

```powershell
pnpm install --frozen-lockfile
pnpm db:indexes
pnpm adaption:smoke
pnpm build
pnpm start
# In another terminal
pnpm worker
```

The submission draft includes the [public source repository](https://github.com/ItzRandom23/ExamLens-AI), verified deployment URL and [2:10 captioned walkthrough](https://github.com/ItzRandom23/ExamLens-AI/releases/tag/hackathon-demo). The organiser lists a submission deadline of December 31, 2026 at 11:59 PM IST and asks for an Adaption implementation breakdown, a public repository, a live deployment link where applicable and a 1–3 minute demonstration video. [Official Build with Adaption listing](https://api.unstop.com/workshops-webinars/build-with-adaption-gdg-on-campus-iimt-meerut-1844345)
