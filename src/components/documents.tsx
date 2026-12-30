"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { FileText, FileUp, FolderOpen, Plus, Trash2 } from "lucide-react";
import { kinds, metadata, type DocKind, type Metadata, type Topic } from "@/domain/schema";
import { PageHead } from "./insights";
import { Button, ButtonLink, Dialog, Empty, Field, Notice, Tag, json, message } from "./ui";
import type { DocumentRecord, StartJob, WorkspaceAction } from "./workspace-types";

function readMetadata(fields: FormData) {
  return metadata.parse(Object.fromEntries([...fields.entries()].filter(([key, value]) => key !== "file" && key !== "kind" && value !== "")));
}

function MetadataFields({ initial }: { initial?: Metadata }) {
  return <div className="el-fields">
    <Field label="Examination year"><input className="el-input" name="year" type="number" min="1900" max="2100" placeholder="e.g. 2025" title="For a syllabus, enter its effective year." defaultValue={initial?.year} /></Field>
    <Field label="Examination session"><input className="el-input" name="session" maxLength={140} placeholder="e.g. November" defaultValue={initial?.session} /></Field>
    <Field label="Maximum marks"><input className="el-input" name="marks" type="number" min="1" max="500" step="any" defaultValue={initial?.marks} /></Field>
    <Field label="Duration in minutes"><input className="el-input" name="duration" type="number" min="1" max="720" defaultValue={initial?.duration} /></Field>
    <Field label="Subject"><input className="el-input" name="subject" maxLength={140} defaultValue={initial?.subject} /></Field>
    <Field label="Institution"><input className="el-input" name="institution" maxLength={140} defaultValue={initial?.institution} /></Field>
    <Field label="Exam type"><input className="el-input" name="examType" maxLength={140} defaultValue={initial?.examType} /></Field>
    <Field label="Paper variant"><input className="el-input" name="variant" maxLength={140} defaultValue={initial?.variant} /></Field>
    <Field label="Source information" full><input className="el-input" name="source" maxLength={140} defaultValue={initial?.source} /></Field>
  </div>;
}

function TitledFiles({ files, onRemove }: { files: File[]; onRemove: (index: number) => void }) {
  return <ul className="el-compact-list" aria-label="Selected files">{files.map((file, i) => <li key={`${file.name}:${file.size}:${i}`} className="el-actions">
    <FileText size={15} aria-hidden="true" /><span className="break-all">{file.name}</span>
    <Button styleType="quiet" onClick={() => onRemove(i)} aria-label={`Remove ${file.name}`}>Remove</Button>
  </li>)}</ul>;
}

function uploadFile(url: string, file: File, kind: DocKind, info: Metadata, progress: (value: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.responseType = "json";
    xhr.timeout = 120000;
    xhr.upload.onprogress = event => { if (event.lengthComputable) progress(event.loaded / event.total); };
    xhr.onerror = xhr.ontimeout = () => reject(new Error("Upload interrupted. Please retry."));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(xhr.response?.error ?? "Could not upload this document."));
    };
    const body = new FormData();
    body.set("file", file);
    body.set("kind", kind);
    Object.entries(info).forEach(([key, value]) => { if (value !== undefined) body.set(key, String(value)); });
    xhr.send(body);
  });
}

function UploadDialog({ api, close, refresh }: { api: string; close: () => void; refresh: () => Promise<unknown> }) {
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [kind, setKind] = useState<DocKind>("Historical paper");
  const [status, setStatus] = useState<number>();
  const [errors, setErrors] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const uploading = status !== undefined;
  function add(incoming: FileList | null) {
    if (!incoming) return;
    setFiles(previous => [...previous, ...Array.from(incoming).filter(file => !previous.some(item => item.name === file.name && item.size === file.size))]);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!files.length || uploading) return;
    let info: Metadata;
    try { info = readMetadata(new FormData(event.currentTarget)); } catch (error) { setErrors([message(error)]); return; }
    setStatus(0);
    setErrors([]);
    const failed: File[] = [];
    const issues: string[] = [];
    for (const [index, file] of files.entries()) {
      try { await uploadFile(`${api}/documents`, file, kind, info, progress => setStatus(Math.round((index + progress) * 100 / files.length))); }
      catch (error) { failed.push(file); issues.push(`${file.name} · ${message(error)}`); }
      setStatus(Math.round((index + 1) * 100 / files.length));
    }
    try { await refresh(); } catch (error) { issues.push(message(error)); }
    setStatus(undefined);
    setFiles(failed);
    setErrors(issues);
    if (!issues.length) close();
  }
  return <Dialog title="Upload documents" onClose={() => { if (!uploading) close(); }}>
    <form className="el-form" onSubmit={submit}>
      <div className="el-drop" data-dragging={dragging} onDragOver={event => { event.preventDefault(); if (!uploading) setDragging(true); }}
        onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); if (!uploading) add(event.dataTransfer.files); }}>
        <span className="el-icon-tile"><FileUp size={18} aria-hidden="true" /></span>
        <p>Drop PDF, TXT, PNG or JPEG files here</p>
        <Button disabled={uploading} onClick={() => input.current?.click()}>Choose files</Button>
        <input ref={input} type="file" multiple className="sr-only" aria-label="Choose document files" tabIndex={-1} accept=".pdf,.txt,.png,.jpg,.jpeg,application/pdf,text/plain,image/png,image/jpeg" onChange={event => { add(event.target.files); event.target.value = ""; }} />
      </div>
      <TitledFiles files={files} onRemove={index => { if (!uploading) setFiles(items => items.filter((_, i) => index !== i)); }} />
      <Field label="Document kind"><select className="el-input" value={kind} disabled={uploading} onChange={event => setKind(event.target.value as DocKind)}>{kinds.map(item => <option key={item}>{item}</option>)}</select></Field>
      <details><summary>Optional metadata for selected files</summary><div style={{ marginTop: 10 }}><MetadataFields /></div></details>
      <p className="el-muted el-small">Document text may be sent to Adaption when you start processing. Upload material you are authorised to use.</p>
      {errors.map(error => <Notice key={error} tone="error">{error}</Notice>)}
      {uploading && <><progress className="el-progress" aria-label="Upload progress" value={status} max="100" /><span className="el-small el-muted">{status}% transferred</span></>}
      <div className="el-actions"><Button type="submit" styleType="primary" disabled={!files.length} busy={uploading}>Upload {files.length || ""} {files.length === 1 ? "file" : "files"}</Button></div>
    </form>
  </Dialog>;
}

export function DocumentsView({ documents, topics, base, api, demo, busy, adaption, act, startJob, refresh }: {
  documents: DocumentRecord[]; topics: Topic[]; base: string; api: string; demo: boolean; busy: boolean; adaption: boolean; act: WorkspaceAction; startJob: StartJob; refresh: () => Promise<unknown>;
}) {
  const [upload, setUpload] = useState(false);
  const [edit, setEdit] = useState<DocumentRecord>();
  const [remove, setRemove] = useState<DocumentRecord>();
  const [modalError, setModalError] = useState("");
  const startable = documents.some(doc => ["Uploaded", "Failed"].includes(doc.stage));
  return <>
    <PageHead title="Documents" description="Manage your source papers, syllabus and extraction review.">
      {!demo && <><Button onClick={() => setUpload(true)}><Plus size={16} aria-hidden="true" />Upload documents</Button>
        <Button styleType="primary" disabled={!startable || !adaption} busy={busy} onClick={() => { void startJob("process").catch(() => undefined); }}>Process documents</Button></>}
    </PageHead>
    <div className="el-grid">
      {demo ? <Notice>These sources are synthetic Operating Systems materials prepared for the demonstration.</Notice>
        : !adaption && <Notice tone="warning">Adaption credentials are required to process private documents. You can upload files while waiting for the service to be configured.</Notice>}
      {documents.length ? <section className="el-card el-card-pad">
        <header className="el-card-head"><h2>Source files</h2><Tag>{documents.length} documents</Tag></header>
        {documents.map(doc => <article className="el-doc-row" key={doc._id}>
          <span className="el-icon-tile"><FileText size={17} aria-hidden="true" /></span>
          <div><h3>{doc.filename}</h3><p className="el-small el-muted">{[doc.kind, doc.year, doc.session, doc.pages ? `${doc.pages} page${doc.pages === 1 ? "" : "s"}` : undefined,
            doc.marks ? `${doc.marks} marks` : undefined].filter(Boolean).join(" · ")}</p>
            <div style={{ marginTop: 6 }}><Tag tone={doc.stage === "Failed" ? "red" : doc.stage === "Ready" ? "teal" : doc.stage === "Awaiting review" ? "amber" : "violet"}>{doc.stage}</Tag></div>
            {doc.error && <p className="el-small" style={{ color: "var(--red)", marginTop: 6 }}>{doc.error}</p>}
          </div>
          <div className="el-actions">
            {["Historical paper", "Internal assessment", "Sample paper"].includes(doc.kind) && ["Ready", "Awaiting review"].includes(doc.stage) && <Link className="el-btn" href={`${base}?view=questions&documentId=${doc._id}`}>Review</Link>}
            {!demo && <>
              <a className="el-btn" href={`${api}/documents/${doc._id}/file`}>File</a>
              {doc.stage === "Failed" && <Button disabled={!adaption || busy} onClick={() => { void startJob("process", { documentId: doc._id }).catch(() => undefined); }}>Retry</Button>}
              <Button disabled={busy} onClick={() => { setModalError(""); setEdit(doc); }}>Edit</Button>
              <Button className="el-btn-icon" styleType="danger" disabled={busy} aria-label={`Delete ${doc.filename}`} onClick={() => { setModalError(""); setRemove(doc); }}><Trash2 size={16} aria-hidden="true" /></Button>
            </>}
          </div>
        </article>)}
      </section> : <Empty icon={FolderOpen} title="No documents uploaded" actions={<Button styleType="primary" onClick={() => setUpload(true)}>Add documents</Button>}>
        Start with at least one previous exam paper and add the current syllabus for source-backed topic mapping.
      </Empty>}
      {topics.length > 0 && <section className="el-card el-card-pad">
        <header className="el-card-head"><div><h2>Syllabus topics</h2><p className="el-muted el-small">{documents.some(doc => doc.kind === "Current syllabus" && doc.stage === "Ready") ? "Topics from the current syllabus" : "Topics available for mapping"}</p></div></header>
        <div className="el-compact-list">{[...Map.groupBy(topics, topic => topic.unit)].map(([unit, items]) => <details className="el-section" key={unit}>
          <summary><strong>{unit}</strong> · {items.length} topic{items.length === 1 ? "" : "s"}</summary>
          <div className="el-compact-list" style={{ marginTop: 9 }}>{items.map(topic => <div key={topic.id}>
            <div className="el-actions"><strong>{topic.title}</strong>{topic.status === "new" && <Tag tone="teal">New</Tag>}{topic.status === "removed" && <Tag>Removed</Tag>}</div>
            {topic.subtopics?.length ? <div className="el-small el-muted">{topic.subtopics.join(" · ")}</div> : null}
          </div>)}</div>
        </details>)}</div>
      </section>}
      {demo && <ButtonLink href="/app">Create a private workspace</ButtonLink>}
    </div>
    {upload && <UploadDialog api={api} close={() => setUpload(false)} refresh={refresh} />}
    {edit && <Dialog title="Edit document metadata" onClose={() => setEdit(undefined)}>
      <form className="el-form" onSubmit={async event => {
        event.preventDefault();
        try { await act(json("PATCH", readMetadata(new FormData(event.currentTarget))), `/documents/${edit._id}`); setEdit(undefined); }
        catch (error) { setModalError(message(error)); }
      }}>
        <p>{edit.filename}</p><MetadataFields initial={edit} />
        {modalError && <Notice tone="error">{modalError}</Notice>}
        <div className="el-actions"><Button styleType="primary" busy={busy} type="submit">Save metadata</Button></div>
      </form>
    </Dialog>}
    {remove && <Dialog title="Delete document?" onClose={() => setRemove(undefined)}>
      <div className="el-lines"><p>Delete <strong>{remove.filename}</strong>, its extracted content and analyses derived from this workspace’s sources?</p>
        {modalError && <Notice tone="error">{modalError}</Notice>}
        <div className="el-actions"><Button onClick={() => setRemove(undefined)}>Keep document</Button><Button styleType="danger" busy={busy} onClick={async () => {
          try { await act(json("DELETE"), `/documents/${remove._id}`); setRemove(undefined); } catch (error) { setModalError(message(error)); }
        }}>Delete document</Button></div>
      </div>
    </Dialog>}
  </>;
}
