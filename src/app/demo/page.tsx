import { WorkspaceClient } from "@/components/workspace";
import { resolveView, type DocumentRecord, type WorkspaceData } from "@/components/workspace-types";
import { demoAnalysis, demoBacktest, demoMock, demoPapers, demoPlan, demoTopics, demoWorkspace } from "@/domain/demo";

export const metadata = { title: "Operating Systems demo" };
const documents: DocumentRecord[] = [
  { _id: "demo-syllabus", kind: "Current syllabus", filename: "Operating Systems syllabus", stage: "Ready" },
  ...[...demoPapers].reverse().map(({ id, title, year, session, marks, duration, questions }) => ({
    _id: id, filename: title, kind: "Historical paper" as const, stage: questions.some(question => question.status === "review") ? "Awaiting review" : "Ready",
    pages: Math.max(...questions.map(question => question.page)), year, session, marks, duration,
  })),
];
const demoData: WorkspaceData = {
  workspace: { ...demoWorkspace, _id: demoWorkspace.id, revision: 1 }, documents, jobs: [],
  analysis: { _id: "analysis-demo", revision: 1, data: demoAnalysis },
  mocks: [{ _id: demoMock.id, revision: 1, data: demoMock }],
  plan: { _id: "plan-demo", revision: 1, data: demoPlan },
  backtest: { _id: "validation-demo", revision: 1, data: demoBacktest },
  bookmarks: [], topics: demoTopics, usage: [], adaptionReady: false,
};

export default async function DemoPage({ searchParams }: { searchParams: Promise<{ view?: string | string[]; documentId?: string }> }) {
  const { view, documentId } = await searchParams;
  return <WorkspaceClient id={demoWorkspace.id} view={resolveView(view)} documentId={typeof documentId === "string" ? documentId : undefined}
    demoData={demoData} demoQuestions={demoPapers.flatMap(paper => paper.questions.map(question => ({ ...question, filename: paper.title, year: paper.year })))} />;
}
