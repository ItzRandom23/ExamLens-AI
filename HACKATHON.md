# ExamLens AI

Know what matters before your next exam.

Developed by IR Interactive Studios for the Build with Adaption Hack Sprint.

## Short description

ExamLens AI turns past examination papers and a current syllabus into evidence-backed topic priorities, realistic mock papers, and study plans.

## Submission description

Students often spend hours reading past papers to work out which topics recur, how marks are distributed, and whether the syllabus has changed. ExamLens AI organises that material in a subject-specific workspace. Students upload papers and a syllabus, review the extracted questions, and open a ranked topic to see the source questions, examination sessions and score components behind its priority.

Adaption handles the academic interpretation. It extracts question structure, identifies concepts, maps questions to syllabus topics, and groups paraphrased questions that assess the same concept. The scoring engine uses the resulting records to calculate historical frequency, syllabus relevance, recency, marks share and supported recurrence. Students can generate a practice paper from those priorities. The application checks marks, question types and optional alternatives against the configured exam structure.

Historical validation ranks topics using exams dated before a cutoff. The ranking is frozen before comparison with a later exam, and the hybrid score is evaluated alongside frequency-only, recency-only and seeded random baselines.

## Technical implementation

- Next.js and TypeScript host the workspace and server API. Better Auth manages private sessions.
- MongoDB stores workspaces, source records and versioned results. GridFS stores uploads, and a persistent worker claims jobs using MongoDB leases.
- Adaption is the exclusive external inference provider. The server calls `POST /api/v1/responses` at `https://api.prod.adaptionlabs.ai` and supports model discovery with `GET /api/v1/models`. The default is `gemma-4-31b-it`, a direct hosted model with a documented 256,000-token context window. The authenticated smoke test and the complete student browser journey passed with this model on synthetic exam uploads. [Responses API](https://docs.adaptionlabs.ai/api/resources/responses/methods/create), [Hosted models](https://docs.adaptionlabs.ai/inference-stacks/models/)
- The server validates generated records before persisting them and calculates priorities deterministically. It can transmit relevant extracted text to Adaption for inference. [Adaption privacy policy](https://adaptionlabs.ai/privacy-policy)

## Judge walkthrough

1. Open **Explore the demo**. The Operating Systems workspace uses synthetic past papers and a synthetic syllabus.
2. Select **Analysis**. Open a topic and inspect its score breakdown and page references.
3. Open **Important Questions** to compare historical question variants.
4. Open **Mock Papers** to see a practice paper. In a configured private workspace, generate a new paper from a marked section structure.
5. Open **Validation**. Compare the ranking methods on the held-out sessions and read the limitations of the synthetic evaluation.
6. Create a private workspace to try uploads and live Adaption processing where it has been configured.

## Submission links

| Required asset | URL |
| --- | --- |
| Public GitHub repository | [ItzRandom23/ExamLens-AI](https://github.com/ItzRandom23/ExamLens-AI) |
| Live deployment | [ExamLens AI](https://examlens-web-production.up.railway.app) |
| 1–3 minute demo video | [ExamLens AI walkthrough (2:10)](https://github.com/ItzRandom23/ExamLens-AI/releases/tag/hackathon-demo) |

The organiser lists individual participation and a project submission deadline of **31 December 2026 at 11:59 p.m. IST**. Include the public repository with setup instructions, an implementation breakdown of the Adaption API and model, a live link where applicable, and a walkthrough video. [Official Build with Adaption listing](https://api.unstop.com/workshops-webinars/build-with-adaption-gdg-on-campus-iimt-meerut-1844345)

The published walkthrough shows the live app processing synthetic papers with Adaption. The [walkthrough script](DEMO_SCRIPT.md) documents the storyboard.
