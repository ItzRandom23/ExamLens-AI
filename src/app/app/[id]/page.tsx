import { WorkspaceClient } from "@/components/workspace";
import { resolveView } from "@/components/workspace-types";

export const metadata = { title: "Exam workspace" };

export default async function WorkspacePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string | string[]; documentId?: string }>;
}) {
  const [{ id }, { view, documentId }] = await Promise.all([params, searchParams]);
  return <WorkspaceClient key={id} id={id} view={resolveView(view)} documentId={typeof documentId === "string" ? documentId : undefined} />;
}
