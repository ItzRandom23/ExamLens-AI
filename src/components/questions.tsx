"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Bookmark, BookOpenCheck, Check, Pencil, Search } from "lucide-react";
import { preparation, types } from "@/domain/schema";
import type { Topic } from "@/domain/schema";
import { PageHead } from "./insights";
import { Button, Dialog, Empty, ErrorState, Field, Loading, Notice, Tag, json, message, request } from "./ui";
import type { BookmarkRecord, DocumentRecord, QuestionRecord, WorkspaceAction } from "./workspace-types";

type Sort = "source" | "marks" | "repeated" | "priority";
const questionId = (question: QuestionRecord) => question._id ?? question.id;

function ReviewQuestion({ api, question, act, close, refresh, topics, demo }: {
  api: string; question: QuestionRecord; act: WorkspaceAction; close: () => void; refresh: () => Promise<void>; topics: Topic[]; demo: boolean;
}) {
  const [page, setPage] = useState<string>();
  const [error, setError] = useState("");
  const [sourceError, setSourceError] = useState("");
  const [busy, setBusy] = useState(false);
  async function loadPage() {
    setSourceError("");
    try {
      const result = await request<{ text: string }>(`${api}/documents/${question.documentId}/pages/${question.page}`);
      setPage(result.text || "No text was extracted from this page.");
    } catch (err) { setSourceError(message(err)); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await act(json("PATCH", { text: data.get("text"), marks: data.get("marks") ? Number(data.get("marks")) : null,
        type: data.get("type"), topicIds: data.getAll("topicIds"), status: data.get("status") }), `/questions/${questionId(question)}`);
      await refresh();
      close();
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  return <Dialog title={demo ? "Source question" : "Review extracted question"} onClose={close}>
    <div className="el-lines">
      <section><h3 className="el-block-title">Original extracted wording</h3><p className="el-muted el-small">Page {question.page}{question.number ? ` · Question ${question.number}` : ""}</p><pre className="el-source">{question.original}</pre></section>
      {!demo && <details onToggle={event => { if (event.currentTarget.open && page === undefined && !sourceError) void loadPage(); }}>
        <summary>Read extracted page text</summary>{sourceError ? <div className="el-actions"><Notice tone="error">{sourceError}</Notice><Button onClick={() => void loadPage()}>Retry</Button></div> : page === undefined ? <p className="el-muted">Loading source page…</p> : <pre className="el-source">{page}</pre>}
      </details>}
      {!demo && <form className="el-form" onSubmit={save}>
        <div className="el-fields">
          <Field label="Question text" full><textarea className="el-input" name="text" minLength={4} maxLength={5000} defaultValue={question.text} required /></Field>
          <Field label="Marks"><input className="el-input" name="marks" type="number" min="0.01" max="500" step="any" defaultValue={question.marks ?? ""} /></Field>
          <Field label="Question type"><select className="el-input" name="type" defaultValue={question.type}>{types.map(type => <option key={type}>{type}</option>)}</select></Field>
          <Field label="Review status"><select className="el-input" name="status" defaultValue={question.status}><option value="approved">Approved</option><option value="review">Needs review</option><option value="excluded">Excluded</option></select></Field>
        </div>
        {topics.length > 0 && <fieldset className="el-section"><legend>Syllabus topics</legend><div className="el-checklist">{topics.filter(topic => topic.status !== "removed").map(topic => <label key={topic.id} className="el-check">
          <input type="checkbox" name="topicIds" value={topic.id} defaultChecked={question.topicIds.includes(topic.id)} />{topic.title}
        </label>)}</div></fieldset>}
        {error && <Notice tone="error">{error}</Notice>}
        <div className="el-actions"><Button type="submit" styleType="primary" busy={busy}>Save review</Button></div>
      </form>}
    </div>
  </Dialog>;
}

export function QuestionsView({ demo, api, documentId, documents, topics, bookmarks, demoQuestions, scores, act }: {
  demo: boolean; api: string; documentId?: string; documents: DocumentRecord[]; topics: Topic[]; bookmarks: BookmarkRecord[]; demoQuestions?: QuestionRecord[];
  scores: Map<string, number>; act: WorkspaceAction;
}) {
  const [rows, setRows] = useState<QuestionRecord[]>(demoQuestions ?? []);
  const [cursor, setCursor] = useState<string | null>();
  const [loading, setLoading] = useState(!demo);
  const [error, setError] = useState("");
  const [document, setDocument] = useState(documentId ?? "");
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState<Sort>("source");
  const [status, setStatus] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [review, showReview] = useState<QuestionRecord>();
  const [changing, setChanging] = useState("");
  const load = useCallback(async (after?: string, signal?: AbortSignal) => {
    if (demo) return;
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams();
      if (document) query.set("documentId", document);
      if (after) query.set("cursor", after);
      const result = await request<{ questions: QuestionRecord[]; cursor?: string }>(`${api}/questions?${query}`, { signal });
      if (signal?.aborted) return;
      setRows(items => after ? [...items, ...result.questions] : result.questions);
      setCursor(result.cursor);
    } catch (err) { if (!signal?.aborted) setError(message(err)); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [api, demo, document]);
  useEffect(() => {
    const controller = new AbortController();
    void load(undefined, controller.signal);
    return () => controller.abort();
  }, [load]);

  const groupCounts = new Map<string, number>();
  rows.forEach(question => { if (question.groupId) groupCounts.set(question.groupId, (groupCounts.get(question.groupId) ?? 0) + 1); });
  const topicScores = (question: QuestionRecord) => Math.max(0, ...question.topicIds.map(id => scores.get(id) ?? 0));
  const repeated = (question: QuestionRecord) => question.groupId ? groupCounts.get(question.groupId) ?? 0 : 0;
  const bookmarkMap = new Map(bookmarks.map(item => [item.questionId, item]));
  const visible = rows.filter(question => (!document || question.documentId === document) && (!type || question.type === type) && (!status || question.status === status)
    && (!savedOnly || bookmarkMap.get(questionId(question))?.saved)
    && (!search || `${question.text} ${question.concept} ${question.original}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())));
  if (sort === "marks") visible.sort((a, b) => (b.marks ?? -1) - (a.marks ?? -1));
  if (sort === "repeated") visible.sort((a, b) => repeated(b) - repeated(a));
  if (sort === "priority") visible.sort((a, b) => topicScores(b) - topicScores(a));
  async function change(question: QuestionRecord, saved: boolean, state: BookmarkRecord["preparation"]) {
    const id = questionId(question);
    setChanging(id);
    setError("");
    try { await act(json("POST", { saved, preparation: state }), `/questions/${id}/bookmark`); }
    catch (err) { setError(message(err)); }
    finally { setChanging(""); }
  }
  return <>
    <PageHead title="Important Questions" description="Review source wording, compare recurring concepts and track practice." />
    <div className="el-grid">
      <section className="el-card el-card-pad"><div className="el-filter-row">
        <Field label="Search extracted questions"><input className="el-input" type="search" value={search} placeholder="Question text or concept" onChange={event => setSearch(event.target.value)} /></Field>
        <Field label="Document"><select className="el-input" value={document} onChange={event => setDocument(event.target.value)}><option value="">All documents</option>{documents.map(item => <option key={item._id} value={item._id}>{item.filename}</option>)}</select></Field>
        <Field label="Question format"><select className="el-input" value={type} onChange={event => setType(event.target.value)}><option value="">All formats</option>{types.map(item => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Review status"><select className="el-input" value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option><option value="review">Needs review</option><option value="approved">Approved</option><option value="excluded">Excluded</option></select></Field>
        <Field label="Sort"><select className="el-input" value={sort} onChange={event => setSort(event.target.value as Sort)}><option value="source">Source order</option><option value="priority">Topic priority</option><option value="marks">Highest marks</option><option value="repeated">Most repeated</option></select></Field>
      </div>
      {!demo && <label className="el-check" style={{ marginTop: 10 }}><input type="checkbox" checked={savedOnly} onChange={event => setSavedOnly(event.target.checked)} />Bookmarked only</label>}
      </section>
      {cursor && <p className="el-small el-muted">Search, sorting and filters apply to loaded questions. Load more to include the next page.</p>}
      {error && (rows.length ? <Notice tone="error">{error}</Notice> : <ErrorState retry={() => { void load(); }}>{error}</ErrorState>)}
      {loading && !rows.length ? <Loading label="Loading extracted questions" /> : !visible.length && !error ? <Empty title="No matching questions" icon={Search}>Adjust filters or process a historical exam paper to extract its questions.</Empty> : null}
      <div className="el-questions">{visible.map(question => {
        const id = questionId(question);
        const source = documents.find(item => item._id === question.documentId);
        const saved = bookmarkMap.get(id);
        return <article className="el-card el-card-pad el-question" key={id}>
          <div className="el-actions">
            <Tag tone="violet">{source?.kind === "Sample paper" ? "Sample question" : source?.kind === "Internal assessment" ? "Internal assessment question" : "Historical question"}</Tag>{question.status === "review" && <Tag tone="amber">Needs review</Tag>}
            {question.status === "excluded" && <Tag tone="red">Excluded</Tag>}{question.optionalGroup && <Tag>Optional group {question.optionalGroup}</Tag>}
            {repeated(question) > 1 && <Tag tone="teal">{repeated(question)} related records</Tag>}
          </div>
          <h3>{question.number ? `${question.number}. ` : ""}{question.text}</h3>
          <p className="el-muted el-small">{[source?.filename ?? question.filename, source?.year ?? question.year, `Page ${question.page}`, question.type, question.marks === null ? "Marks unavailable" : `${question.marks} marks`].filter(Boolean).join(" · ")}</p>
          <div className="el-actions">
            {question.topicIds.flatMap(topicId => {
              const topic = topics.find(item => item.id === topicId);
              return topic ? [<Tag key={topicId}>{topic.title}</Tag>] : [];
            })}
          </div>
          <div className="el-actions">
            <Button onClick={() => showReview(question)}>{demo ? <BookOpenCheck size={15} /> : <Pencil size={15} />}{demo ? "View source" : "Review"}</Button>
            {!demo && <>
              <Button aria-pressed={!!saved?.saved} disabled={changing === id} onClick={() => { void change(question, !saved?.saved, saved?.preparation ?? "Not started"); }}>
                {saved?.saved ? <Check size={15} /> : <Bookmark size={15} />}{saved?.saved ? "Bookmarked" : "Bookmark"}
              </Button>
              <select className="el-input" style={{ width: "auto" }} aria-label={`Preparation status for question ${question.number ?? id}`} disabled={changing === id} value={saved?.preparation ?? "Not started"} onChange={event => { void change(question, !!saved?.saved, event.target.value as BookmarkRecord["preparation"]); }}>
                {preparation.map(item => <option key={item}>{item}</option>)}
              </select>
            </>}
          </div>
        </article>;
      })}</div>
      {cursor && <div><Button busy={loading} onClick={() => { void load(cursor); }}>Load more questions</Button></div>}
    </div>
    {review && <ReviewQuestion api={api} demo={demo} question={review} topics={topics} act={act} refresh={() => load()} close={() => showReview(undefined)} />}
  </>;
}
