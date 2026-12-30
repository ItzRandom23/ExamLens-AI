import type { Analysis, Backtest, MockSection, Task } from "@/domain/engine";
import type { DocKind, Metadata, MockInput, Question, Topic, WorkspaceInput, preparation } from "@/domain/schema";

export type WorkspaceRecord = WorkspaceInput & { _id: string; revision?: number };
export type DocumentRecord = Metadata & { _id: string; kind: DocKind; filename: string; bytes?: number; stage: string; pages?: number; error?: string };
export type JobRecord = { _id: string; type: string; stage: string; progress: number; status: string; error?: string };
export type QuestionRecord = Question & { _id?: string; filename?: string; year?: number };
export type BookmarkRecord = { questionId: string; saved: boolean; preparation: typeof preparation[number] };
export type Artifact<T> = { _id: string; revision: number; data: T; createdAt?: string };
export type Provenance = { provider?: "Adaption" | "Test fixture"; model?: string };
export type MockStructure = { marks: number; duration: number; sections: MockInput["sections"]; support: number };
export type MockPaper = Omit<MockInput, "sections"> & Provenance & { title?: string; sections: MockSection[]; instructions?: string[] | string };
export type UsageRecord = { day?: string; model?: string; requests?: number; input?: number; output?: number; cost?: number; cacheHits?: number };
export type WorkspaceData = {
  workspace: WorkspaceRecord;
  documents: DocumentRecord[];
  jobs: JobRecord[];
  analysis?: Artifact<Analysis & Provenance & { inferred?: boolean; structure?: MockStructure | null; patternGuidance?: string }> | null;
  analyses?: Pick<Artifact<Analysis>, "_id" | "revision" | "createdAt">[];
  mocks: Artifact<MockPaper>[];
  plan?: Artifact<Task[] | ({ tasks: Task[] } & Provenance)> | null;
  backtest?: Artifact<Backtest & Provenance & { syllabusBasis?: string }> | null;
  bookmarks: BookmarkRecord[];
  topics: Topic[];
  usage: UsageRecord[];
  adaptionReady: boolean;
};
export const views = ["overview", "documents", "analysis", "questions", "mock", "planner", "validation", "settings"] as const;
export type View = typeof views[number];
export type WorkspaceAction = (init: RequestInit, path: string) => Promise<unknown>;
export type StartJob = (type: string, input?: object) => Promise<unknown>;
export const labels: Record<View, string> = {
  overview: "Overview", documents: "Documents", analysis: "Analysis", questions: "Important Questions",
  mock: "Mock Papers", planner: "Study Planner", validation: "Validation", settings: "Settings",
};
export function resolveView(value?: string | string[]): View {
  return views.find(view => view === value) ?? "overview";
}
