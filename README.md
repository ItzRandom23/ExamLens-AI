# ExamLens AI

**Know what matters before your next exam.** Built by IR Interactive Studios for the Build with Adaption Hack Sprint.

ExamLens turns previous-year examination papers and a syllabus into evidence-backed revision priorities. Students can review page-linked questions, generate practice papers, schedule revision and see how the ranking would have performed on later historical exams.

![ExamLens AI landing page](docs/screenshots/landing.png)

![ExamLens AI synthetic Operating Systems workspace](docs/screenshots/demo-overview.png)

## Try it

[Open the live ExamLens AI app](https://examlens-web-production.up.railway.app), [explore the synthetic demo](https://examlens-web-production.up.railway.app/demo), or [watch the 2:10 walkthrough](https://github.com/ItzRandom23/ExamLens-AI/releases/tag/hackathon-demo).

Open `/demo` for the synthetic Operating Systems workspace. It includes six papers, 41 approved questions, nine active syllabus topics, a printable 60-mark practice paper and a seven-day plan. The demonstration uses authored examples and requires neither an account nor provider access.

For private workspaces, create an email account, add an exam, upload dated historical papers and a syllabus, and select **Process documents**. Review uncertain questions before running **Analysis**. Open **Mock Papers**, **Study Planner** or **Validation** from the same workspace.

## Run locally

Use Node.js 24 or newer, pnpm 12 and MongoDB 8. A local MongoDB process or an Atlas connection both work.

```powershell
pnpm install --frozen-lockfile
Copy-Item environment.example.txt .env.local
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Set `AUTH_SECRET` to the generated value and configure `MONGODB_URI`, `MONGODB_DB` and `APP_URL` in `.env.local`. Create an API key in Adaption account settings and set `ADAPTION_API_KEY` in that file. [Adaption quickstart](https://docs.adaptionlabs.ai/inference-stacks/quickstart/)

```powershell
pnpm db:indexes
pnpm adaption:smoke
pnpm dev
```

In a separate terminal, run `pnpm worker`. With the example configuration, open [http://localhost:3000](http://localhost:3000). For production, run `pnpm build` then `pnpm start` and keep the worker running separately. The [deployment guide](DEPLOYMENT.md) covers containers, Atlas, self-hosted MongoDB, secrets and readiness checks. [The engineering report](ENGINEERING_REPORT.md) records verification and remaining limits.

## Architecture

```mermaid
flowchart LR
    Browser --> Next["Next.js app and API"]
    Next --> Auth["Better Auth"]
    Next --> DB[("MongoDB and GridFS")]
    Auth --> DB
    Worker["Persistent Node.js worker"] --> DB
    Worker --> Extract["PDF.js and Tesseract OCR"]
    Worker --> AI["Adaption Responses API"]
    Worker --> Score["Deterministic scoring and backtesting"]
```

- **Web** uses Next.js, React, strict TypeScript, Tailwind CSS, accessible components, Lucide and Recharts.
- **Persistence** uses MongoDB, Mongoose and GridFS. Workspaces and artifacts are scoped to their owner. Raw extraction is paged, and questions, syllabus versions, jobs, mocks, plans and backtests have independent collections.
- **Processing** runs in a persistent worker. MongoDB leases, heartbeats and bounded retries survive restarts. The interface polls actual job state. Page and question upserts and workspace-scoped AI caches reduce repeated processing.
- **Validation** uses Zod at the upload, request and inference boundaries. Vitest covers services and statistics, while Playwright exercises the browser workflow.

## Adaption

The server uses Adaption as the exclusive inference provider. The configured default, `gemma-4-31b-it`, completed authenticated structured inference. `GET /api/v1/models` discovers available models, and `POST /api/v1/responses` runs inference with a server-side bearer key. The app uses Adaption for question extraction, syllabus interpretation, concept mapping and grouping, study guidance, practice questions and personalised revision advice. Zod validates JSON responses. The app supplies no model tools and sends `store: false`. [Responses endpoint](https://docs.adaptionlabs.ai/api/resources/responses/methods/create), [Hosted models, limits and pricing](https://docs.adaptionlabs.ai/inference-stacks/models/)

Relevant extracted text is sent to Adaption when processing is requested. Removing a workspace deletes its local source material and caches. Adaption's own data handling is governed by its policies. [Adaption privacy policy](https://adaptionlabs.ai/privacy-policy)

## How the ranking works

The score starts with historical frequency (35%), syllabus relevance (25%), recency (15%), normalised marks (15%) and supported recurrence (10%). Unavailable signals are omitted and the remaining weights are renormalised. Near-duplicate papers are excluded and known variants share a session vote. A multi-topic question splits its marks across topics, and optional groups contribute expected attempted marks when their attempt rule is known.

Evidence strength is reported independently. A revision priority from 0 to 100 ranks preparation value. Newly introduced topics remain eligible when historical evidence is absent. Removed topics are excluded from current rankings.

## How validation works

Each fold predicts from earlier years, freezes each method’s Top K list, then evaluates that list against the held-out year. It reports precision, recall, marks coverage and a fold hit rate. Hybrid, frequency, recency and seeded random use the same fold and eligible topics. A current or undated syllabus can limit how closely this simulates the historical exam.

Synthetic demo results across four folds at K=5:

| Method | Precision | Recall | Marks coverage |
| --- | ---: | ---: | ---: |
| Hybrid | 85.0% | 66.1% | 67.1% |
| Historical frequency | 70.0% | 54.8% | 60.1% |
| Recency | 80.0% | 62.5% | 67.1% |
| Seeded random | 65.0% | 50.0% | 46.1% |

These are results for the synthetic dataset. For school or university materials, compare the baselines on your own dated evidence.

## Verification

```powershell
pnpm typecheck
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
```

The default browser test uses an isolated MongoDB instance and a labelled, injected academic fixture provider. The MongoDB and Chromium binaries may download on first use. To run the browser journey against Adaption with your configured key, set `EXAMLENS_TEST_LIVE=1` for that test command. Use `EXAMLENS_TEST_PRODUCTION=1` after building to test the production server.

## Limits and roadmap

- PDF, UTF-8 text, PNG and JPEG are supported. English OCR and page-local extraction work best on clear upright scans. Complex tables, equations, multi-column layouts and questions spanning pages can require review.
- Workspace analysis uses uploaded historical papers. Internal assessments, example papers and exam-pattern documents remain separate source categories.
- Topic membership and extracted wording can be corrected in review. Practice paper syllabus validation checks approved topic identifiers and requested structure.
- Future work includes multilingual OCR, stronger layout reconstruction, calibrated evaluation on licensed real exams and optional Adaptive Data workflows using explicitly authorised records.

[Hackathon submission draft](HACKATHON.md) · [Two-minute demo script](DEMO_SCRIPT.md)
