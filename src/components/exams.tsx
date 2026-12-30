"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, BookOpen, FolderOpen, LockKeyhole, Plus } from "lucide-react";
import type { WorkspaceInput } from "@/domain/schema";
import { AccountActions, WorkspaceForm } from "./account";
import { PageHead } from "./insights";
import { Button, ButtonLink, Dialog, Empty, ErrorState, Loading, RequestError, Tag, json, message, request } from "./ui";
import { WorkspaceShell } from "./workspace-shell";
import type { WorkspaceRecord } from "./workspace-types";

export function Exams() {
  const router = useRouter();
  const [items, setItems] = useState<WorkspaceRecord[]>();
  const [cursor, setCursor] = useState<string>();
  const [error, setError] = useState<Error>();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (after?: string) => {
    setError(undefined);
    setBusy(true);
    try {
      const result = await request<{ workspaces: WorkspaceRecord[]; cursor?: string }>(`/api/workspaces${after ? `?cursor=${encodeURIComponent(after)}` : ""}`);
      setItems(previous => after ? [...(previous ?? []), ...result.workspaces] : result.workspaces);
      setCursor(result.cursor);
    } catch (err) { setError(err instanceof Error ? err : new Error(message(err))); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function create(value: WorkspaceInput) {
    setBusy(true);
    try {
      const workspace = await request<{ id: string }>("/api/workspaces", json("POST", value));
      router.push(`/app/${workspace.id}`);
      setCreating(false);
    } finally { setBusy(false); }
  }

  return <WorkspaceShell topActions={items && <AccountActions compact />}>
    <PageHead title="My Exams" description="Keep each subject’s papers, analysis and revision plan in its own workspace.">
      <ButtonLink href="/demo"><BookOpen size={16} aria-hidden="true" />Open demo</ButtonLink>
      {items && <Button styleType="primary" onClick={() => setCreating(true)}><Plus size={17} aria-hidden="true" />New workspace</Button>}
    </PageHead>
    {error ? error instanceof RequestError && error.status === 401
      ? <Empty icon={LockKeyhole} title="Sign in to create workspaces" actions={<><ButtonLink href="/sign-in" primary>Sign in</ButtonLink><ButtonLink href="/sign-in?mode=signup">Create an account</ButtonLink></>}>
        Your papers, study plans and saved results are private to your account.
      </Empty>
      : <ErrorState retry={() => { void load(cursor); }}>{error.message}</ErrorState>
      : !items ? <Loading label="Loading examination workspaces" />
      : !items.length ? <Empty icon={FolderOpen} title="Create your first workspace" actions={<Button styleType="primary" onClick={() => setCreating(true)}><Plus size={17} aria-hidden="true" />New workspace</Button>}>
        Add an exam and a subject to start organising your source papers.
      </Empty> : <div className="el-grid el-exams-grid">
        {items.map(item => <Link className="el-card el-card-pad el-exam-card" key={item._id} href={`/app/${item._id}`}>
          <div className="el-job-layout"><span className="el-icon-tile"><FolderOpen size={17} aria-hidden="true" /></span><Tag>{item.examType}</Tag></div>
          <div><h2 className="el-block-title">{item.name}</h2><p className="el-muted">{[item.subject, item.institution].filter(Boolean).join(" · ")}</p></div>
          <p className="el-link">Open workspace <ArrowRight size={15} aria-hidden="true" /></p>
        </Link>)}
      </div>}
    {cursor && !error && <div style={{ marginTop: 14 }}><Button busy={busy} onClick={() => { void load(cursor); }}>Load more workspaces</Button></div>}
    {creating && <Dialog title="New examination workspace" onClose={() => setCreating(false)}><WorkspaceForm button="Create workspace" busy={busy} submit={create} /></Dialog>}
  </WorkspaceShell>;
}
