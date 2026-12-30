"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, LockKeyhole } from "lucide-react";
import { DocumentsView } from "./documents";
import { Overview, AnalysisView } from "./insights";
import { QuestionsView } from "./questions";
import { MockView, PlannerView, ValidationView } from "./preparation";
import { SettingsView } from "./account";
import { Button, ButtonLink, Empty, ErrorState, Loading, Notice, RequestError, json, message, request } from "./ui";
import { WorkspaceShell } from "./workspace-shell";
import type { JobRecord, QuestionRecord, View, WorkspaceData } from "./workspace-types";

function JobStatus({ job, canCancel, cancel }: { job: JobRecord; canCancel: boolean; cancel: () => void }) {
  const pending = ["queued", "running"].includes(job.status);
  return <section className="el-card el-card-pad el-activity" aria-label="Latest workspace job">
    <div className="el-job-layout">
      <div role="status"><strong>{job.stage}</strong>{job.error && <div className="el-small el-muted">{job.error}</div>}</div>
      {pending && canCancel && <Button onClick={cancel}>Cancel job</Button>}
    </div>
    {pending && <progress className="el-progress" max="100" value={job.progress} aria-label="Workspace job progress" />}
  </section>;
}

export function WorkspaceClient({ id, view, documentId, demoData, demoQuestions }: { id: string; view: View; documentId?: string; demoData?: WorkspaceData; demoQuestions?: QuestionRecord[] }) {
  const demo = Boolean(demoData);
  const base = demo ? "/demo" : `/app/${id}`;
  const api = `/api/workspaces/${id}`;
  const [data, setData] = useState<WorkspaceData | undefined>(demoData);
  const [loadError, setLoadError] = useState<Error>();
  const [workError, setWorkError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const working = useRef(false);
  const sequence = useRef(0);
  const latest = data?.jobs[0];
  const removed = deleting && loadError instanceof RequestError && loadError.status === 404;
  const active = !removed && Boolean(latest && ["queued", "running"].includes(latest.status));

  const refresh = useCallback(async () => {
    if (demo) return;
    const current = ++sequence.current;
    try {
      const response = await request<WorkspaceData>(api);
      if (sequence.current === current) {
        setData(response);
        setLoadError(undefined);
      }
    } catch (error) {
      if (sequence.current === current) setLoadError(error instanceof Error ? error : new Error(message(error)));
      throw error;
    }
  }, [api, demo]);

  useEffect(() => { void refresh().catch(() => undefined); }, [refresh]);
  useEffect(() => {
    if (!active || demo) return;
    const polling = window.setInterval(() => { void refresh().catch(() => undefined); }, 1800);
    return () => window.clearInterval(polling);
  }, [active, demo, refresh]);

  async function act(init: RequestInit, path: string) {
    if (demo) return;
    if (working.current) throw new Error("Wait for the current workspace change to finish.");
    working.current = true;
    setBusy(true);
    setWorkError("");
    try {
      const result = await request(`${api}${path}`, init);
      if (init.method === "DELETE" && !path) setDeleting(true);
      await refresh().catch(() => undefined);
      return result;
    } catch (error) {
      setWorkError(message(error));
      throw error;
    } finally {
      setBusy(false);
      working.current = false;
    }
  }

  const startJob = (type: string, input: object = {}) => act(json("POST", { type, ...input }), "/jobs");
  const onRun = () => { void startJob("analysis").catch(() => undefined); };
  const retry = () => { void refresh().catch(() => undefined); };
  const blocked = active || busy;
  return <WorkspaceShell base={base} view={view} subject={data?.workspace.name ?? "Workspace"} demo={demo}>
    {removed ? <Empty icon={CircleAlert} title="Workspace unavailable" actions={<ButtonLink href="/app" primary>My Exams</ButtonLink>}>The deletion job has started. This workspace can no longer be opened.</Empty>
      : !data ? loadError ? loadError instanceof RequestError && loadError.status === 401
      ? <Empty icon={LockKeyhole} title="Sign in to open this workspace" actions={<ButtonLink href="/sign-in" primary>Sign in</ButtonLink>}>Private exam workspaces are available to their owners.</Empty>
      : loadError instanceof RequestError && loadError.status === 404
        ? <Empty icon={CircleAlert} title="Workspace unavailable" actions={<ButtonLink href="/app">My Exams</ButtonLink>}>{loadError.message}</Empty>
        : <ErrorState retry={retry}>{loadError.message}</ErrorState>
      : <Loading />
      : <div className="el-grid">
        {loadError && <Notice tone="error">{loadError.message} <Button onClick={retry}>Retry connection</Button></Notice>}
        {workError && <Notice tone="error">{workError}</Notice>}
        {latest && (active || latest.status === "failed" || latest.status === "cancelled") && <JobStatus job={latest} canCancel={!latest.type.startsWith("delete")} cancel={() => { void act(json("DELETE"), `/jobs/${latest._id}`).catch(() => undefined); }} />}
        <div>
          {view === "overview" && <Overview data={data} base={base} demo={demo} busy={blocked} onRun={onRun} />}
          {view === "documents" && <DocumentsView documents={data.documents} topics={data.topics} base={base} api={api} demo={demo} busy={blocked} adaption={data.adaptionReady} act={act} startJob={startJob} refresh={refresh} />}
          {view === "analysis" && <AnalysisView data={data} base={base} api={api} demo={demo} busy={blocked} onRun={onRun} />}
          {view === "questions" && <QuestionsView key={documentId ?? "all"} api={api} demo={demo} documentId={documentId} documents={data.documents} topics={data.topics} bookmarks={data.bookmarks} demoQuestions={demoQuestions} act={act}
            scores={new Map(data.analysis?.data.ranking.map(topic => [topic.id, topic.score]) ?? [])} />}
          {view === "mock" && <MockView data={data} base={base} demo={demo} busy={blocked} startJob={startJob} />}
          {view === "planner" && <PlannerView data={data} demo={demo} busy={blocked} startJob={startJob} act={act} />}
          {view === "validation" && <ValidationView data={data} base={base} demo={demo} busy={blocked} startJob={startJob} />}
          {view === "settings" && <SettingsView data={data} demo={demo} busy={blocked} act={act} />}
        </div>
      </div>}
  </WorkspaceShell>;
}
