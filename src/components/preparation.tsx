"use client";

import { useState, type FormEvent } from "react";
import { BookOpen, CalendarClock, ClipboardList, FlaskConical, Plus, Printer, Trash2 } from "lucide-react";
import { mockInput, planInput, types, type MockInput } from "@/domain/schema";
import type { Task } from "@/domain/engine";
import { PageHead } from "./insights";
import { Button, ButtonLink, Empty, Field, Notice, Tag, json, message, percentage } from "./ui";
import type { MockPaper, StartJob, WorkspaceAction, WorkspaceData } from "./workspace-types";

function hasCurrentAnalysis(data: WorkspaceData) {
  return data.analysis && data.analysis.revision === data.workspace.revision;
}

function initialSection(marks: number): MockInput["sections"][number] {
  const count = [10, 8, 6, 5, 4, 3, 2, 1].find(value => marks % value === 0 && marks / value <= 100) ?? 1;
  return { title: "Section A", type: "Explanation", offered: count, attempt: count, marks: Math.min(100, marks / count) };
}

function MockForm({ data, busy, startJob }: { data: WorkspaceData; busy: boolean; startJob: StartJob }) {
  const evidence = data.analysis?.data.structure;
  const suggested = evidence && (data.workspace.marks === undefined || data.workspace.marks === evidence.marks) ? evidence : null;
  const expected = data.workspace.marks ?? suggested?.marks ?? 60;
  const [sections, setSections] = useState<MockInput["sections"]>(suggested?.sections ?? [initialSection(expected)]);
  const [error, setError] = useState("");
  const totals = sections.reduce((sum, section) => sum + section.attempt * section.marks, 0);
  const units = [...new Set(data.topics.filter(topic => topic.status !== "removed").map(topic => topic.unit))];
  function changeSection(index: number, patch: Partial<MockInput["sections"][number]>) {
    setSections(items => items.map((item, i) => i === index ? { ...item, ...patch } : item));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const fields = new FormData(event.currentTarget);
    const selected = fields.getAll("units");
    const result = mockInput.safeParse({ marks: Number(fields.get("marks")), duration: Number(fields.get("duration")), difficulty: fields.get("difficulty"), sections, units: selected.length ? selected : undefined });
    if (!result.success) { setError(result.error.issues[0]?.message ?? "Check the paper configuration."); return; }
    try { await startJob("mock", { options: result.data }); } catch (err) { setError(message(err)); }
  }
  return <form className="el-card el-card-pad el-form" onSubmit={submit}>
    <header className="el-card-head"><div><h2>Configure a practice paper</h2><p className="el-muted el-small">Set the number to answer in each section to include optional alternatives.</p></div></header>
    {suggested && <Notice>The starting sections match {suggested.support} historical papers. Review their format and change any field before generating.</Notice>}
    <div className="el-fields">
      <Field label="Total marks"><input name="marks" className="el-input" type="number" min="1" max="300" defaultValue={expected} required /></Field>
      <Field label="Duration in minutes"><input name="duration" className="el-input" type="number" min="15" max="480" defaultValue={data.workspace.duration ?? suggested?.duration ?? 120} required /></Field>
      <Field label="Difficulty"><select name="difficulty" className="el-input" defaultValue="intermediate"><option value="foundational">Foundational</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></Field>
    </div>
    {sections.map((section, index) => <fieldset className="el-section" key={index}>
      <legend>Section {index + 1}</legend><div className="el-fields">
        <Field label="Section title"><input className="el-input" value={section.title} required maxLength={140} onChange={event => changeSection(index, { title: event.target.value })} /></Field>
        <Field label="Question format"><select className="el-input" value={section.type} onChange={event => changeSection(index, { type: event.target.value as MockInput["sections"][number]["type"] })}>{types.map(type => <option key={type}>{type}</option>)}</select></Field>
        <Field label="Questions offered"><input className="el-input" type="number" min="1" max="15" value={section.offered || ""} required onChange={event => changeSection(index, { offered: Number(event.target.value) })} /></Field>
        <Field label="Questions to answer"><input className="el-input" type="number" min="1" max={section.offered || 15} value={section.attempt || ""} required onChange={event => changeSection(index, { attempt: Number(event.target.value) })} /></Field>
        <Field label="Marks per answer"><input className="el-input" type="number" min="1" max="100" value={section.marks || ""} required onChange={event => changeSection(index, { marks: Number(event.target.value) })} /></Field>
      </div>{sections.length > 1 && <Button styleType="danger" onClick={() => setSections(items => items.filter((_, i) => index !== i))}><Trash2 size={15} aria-hidden="true" />Remove section</Button>}
    </fieldset>)}
    <div className="el-actions"><Button disabled={sections.length === 6} onClick={() => setSections(items => [...items, { title: `Section ${String.fromCharCode(65 + items.length)}`, type: "Short answer", offered: 4, attempt: 4, marks: 5 }])}><Plus size={16} aria-hidden="true" />Add section</Button><Tag tone="violet">{totals} attempted marks</Tag></div>
    {units.length > 0 && <fieldset className="el-section"><legend>Limit coverage to selected units</legend><div className="el-checklist">{units.map(unit => <label className="el-check" key={unit}><input name="units" type="checkbox" value={unit} />{unit}</label>)}</div></fieldset>}
    {error && <Notice tone="error">{error}</Notice>}
    <div className="el-actions"><Button type="submit" styleType="primary" disabled={!hasCurrentAnalysis(data) || !data.adaptionReady} busy={busy}>Generate mock paper</Button></div>
  </form>;
}

function PrintableMock({ paper, demo }: { paper: MockPaper; demo: boolean }) {
  return <article className="el-card el-paper el-print-target">
    <div className="el-actions"><Tag tone="violet">{demo ? "Synthetic practice paper" : paper.provider === "Test fixture" ? "Test fixture practice paper" : "AI practice paper"}</Tag>
      {paper.provider === "Adaption" && <Tag>Adaption</Tag>}<Tag>{paper.marks} marks</Tag><Tag>{paper.duration} minutes</Tag>
    </div>
    <h2 className="el-title" style={{ marginTop: 12, fontSize: "1.7rem" }}>{paper.title ?? "Practice examination"}</h2>
    <p className="el-muted">{demo ? "Synthetic practice material prepared for the ExamLens AI demo." : paper.provider === "Test fixture" ? "Practice paper generated by the fixture provider for application testing." : "AI-generated practice examination based on historical patterns. Not an official or leaked examination paper."}</p>
    {paper.instructions && (typeof paper.instructions === "string" ? <p>{paper.instructions}</p> : <ul>{paper.instructions.map(line => <li key={line}>{line}</li>)}</ul>)}
    {paper.sections.map((section, index) => <section className="el-section" style={{ marginTop: 12 }} key={index}>
      <h3 className="el-block-title">{section.title}</h3>
      <p className="el-muted">Answer {section.attempt} of {section.offered} · {section.marks} marks each · {section.attempt * section.marks} attempted marks</p>
      <ol className="el-compact-list" start={section.questions[0]?.number ?? 1}>{section.questions.map((question, i) => <li key={i} value={question.number}><strong>{question.number ?? i + 1}.</strong> {question.text}</li>)}</ol>
    </section>)}
  </article>;
}

export function MockView({ data, demo, busy, base, startJob }: { data: WorkspaceData; demo: boolean; busy: boolean; base: string; startJob: StartJob }) {
  const [selected, choose] = useState("");
  const paper = data.mocks.find(item => item._id === selected) ?? data.mocks[0];
  return <>
    <PageHead title="Mock Papers" description="Practise with a paper built around your syllabus and exam structure.">
      {paper && <Button onClick={() => window.print()}><Printer size={16} aria-hidden="true" />Print or save PDF</Button>}
    </PageHead>
    <div className="el-grid">
      {!demo && !hasCurrentAnalysis(data) && <Notice tone="warning">Run a current analysis before generating a mock paper.</Notice>}
      {!demo && <MockForm key={data.analysis?._id ?? "unanalysed"} data={data} busy={busy} startJob={startJob} />}
      {data.mocks.length > 1 && <Field label="Saved mock papers"><select className="el-input" value={paper?._id ?? ""} onChange={event => choose(event.target.value)}>{data.mocks.map((item, index) => <option key={item._id} value={item._id}>{item.data.title ?? "Practice paper"} · {item.createdAt?.slice(0, 10) ?? `Variant ${data.mocks.length - index}`}</option>)}</select></Field>}
      {paper ? <PrintableMock paper={paper.data} demo={demo} /> : <Empty icon={ClipboardList} title="No practice papers" actions={!data.analysis && <ButtonLink href={`${base}?view=analysis`}>Open analysis</ButtonLink>}>Generate a practice paper and return here to print it or save a PDF.</Empty>}
    </div>
  </>;
}

export function PlannerView({ data, demo, busy, startJob, act }: { data: WorkspaceData; demo: boolean; busy: boolean; startJob: StartJob; act: WorkspaceAction }) {
  const [days, setDays] = useState(() => {
    if (!data.workspace.date) return 7;
    const now = new Date();
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const remaining = (Date.parse(data.workspace.date) - today) / 86400000;
    return remaining >= 0 ? Math.max(1, Math.min(60, remaining)) : 7;
  });
  const [minutes, setMinutes] = useState(Math.min(480, data.workspace.minutes ?? 90));
  const [error, setError] = useState("");
  const [demoTaskProgress, setDemoTaskProgress] = useState<Record<string, boolean>>({});
  const plan = data.plan?.data;
  const tasks = Array.isArray(plan) ? plan : plan?.tasks ?? [];
  const completed = tasks.filter(task => demo ? demoTaskProgress[task.id] ?? task.done : task.done).length;
  const grouped = Map.groupBy(tasks, task => task.day);
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const options = planInput.safeParse({ days, minutes });
    if (!options.success) { setError(options.error.issues[0]?.message ?? "Check the time budget."); return; }
    try { await startJob("plan", { options: options.data }); } catch (err) { setError(message(err)); }
  }
  async function setTask(task: Task, done: boolean) {
    if (demo) { setDemoTaskProgress(previous => ({ ...previous, [task.id]: done })); return; }
    setError("");
    try { await act(json("PATCH", { taskId: task.id, done }), `/plan/${data.plan?._id}`); } catch (err) { setError(message(err)); }
  }
  return <>
    <PageHead title="Study Planner" description="Allocate focused revision, question practice and final review to the time you have." />
    <div className="el-grid">
      {demo ? <Notice>This example plan is based on the synthetic exam workspace. Progress is kept for this page visit.</Notice>
        : <form className="el-card el-card-pad el-form" onSubmit={generate}>
          <div className="el-actions" aria-label="Preparation presets">{[1, 3, 7, 14].map(value => <Button key={value} aria-pressed={days === value} styleType={days === value ? "primary" : ""} onClick={() => setDays(value)}>{value === 1 ? "Exam tomorrow" : `${value} days`}</Button>)}</div>
          <div className="el-fields">
            <Field label="Study days"><input className="el-input" type="number" min="1" max="60" value={days || ""} required onChange={event => setDays(Number(event.target.value))} /></Field>
            <Field label="Minutes per day"><input className="el-input" type="number" min="15" max="480" value={minutes || ""} required onChange={event => setMinutes(Number(event.target.value))} /></Field>
          </div>
          {!hasCurrentAnalysis(data) && <p className="el-muted">Run a current analysis to prioritise and schedule topics.</p>}
          <div className="el-actions"><Button type="submit" styleType="primary" busy={busy} disabled={!hasCurrentAnalysis(data) || !data.adaptionReady}>{tasks.length ? "Regenerate plan" : "Generate plan"}</Button></div>
        </form>}
      {error && <Notice tone="error">{error}</Notice>}
      {!Array.isArray(plan) && plan?.provider === "Test fixture" && <Notice>Study guidance in this plan came from a test fixture.</Notice>}
      {!tasks.length ? <Empty icon={CalendarClock} title="No study plan yet">Generate a study plan after analysis to turn topic priorities into a daily schedule.</Empty>
        : <>
          <section className="el-card el-card-pad"><header className="el-card-head"><h2>Revision progress</h2><div className="el-actions">
            {!Array.isArray(plan) && plan?.provider === "Adaption" && <Tag tone="violet">Adaption guidance</Tag>}
            <Tag tone="teal">{completed} of {tasks.length} tasks complete</Tag></div></header>
            <progress className="el-progress" aria-label="Revision progress" max={tasks.length} value={completed} />
          </section>
          <div className="el-grid el-dashboard-grid">{[...grouped.entries()].map(([day, items]) => <section className="el-card el-card-pad" key={day}>
            <header className="el-card-head"><h2>Day {day}</h2><Tag>{items.reduce((sum, item) => sum + item.minutes, 0)} min</Tag></header>
            {items.map(task => <div className="el-task" key={task.id}>
              <label className="el-check"><input type="checkbox" checked={demo ? demoTaskProgress[task.id] ?? task.done : task.done} disabled={busy} onChange={event => { void setTask(task, event.target.checked); }} />
                <span><strong>{task.title}</strong>{task.guidance && <p className="el-small el-muted">{task.guidance}</p>}</span></label>
              <Tag>{task.kind} · {task.minutes} min</Tag>
            </div>)}
          </section>)}</div>
        </>}
    </div>
  </>;
}

export function ValidationView({ data, demo, busy, startJob, base }: { data: WorkspaceData; demo: boolean; busy: boolean; startJob: StartJob; base: string }) {
  const [k, setK] = useState(3);
  const result = data.backtest?.data;
  const eligible = new Set(data.documents.filter(doc => doc.kind === "Historical paper" && doc.year && ["Ready", "Awaiting review"].includes(doc.stage)).map(doc => doc.year)).size;
  const syllabus = data.documents.some(doc => doc.kind === "Current syllabus" && ["Ready", "Awaiting review"].includes(doc.stage));
  return <>
    <PageHead title="Validation" description="Evaluate revision rankings against held-out examination years." />
    <div className="el-grid">
      <section className="el-card el-card-pad">
        <header className="el-card-head"><div><h2>Chronological backtesting</h2><p className="el-muted">For each held-out year, rank from earlier papers, freeze the topic list and then compare it with the held-out questions.</p></div><span className="el-icon-tile"><FlaskConical size={18} aria-hidden="true" /></span></header>
        {demo ? <Notice>Results below are measured on synthetic source papers. They describe this demonstration dataset.</Notice> :
          <form className="el-actions" onSubmit={event => { event.preventDefault(); void startJob("backtest", { k }).catch(() => undefined); }}>
            <Field label="Top K topics"><input className="el-input" style={{ maxWidth: 120 }} min="1" max="30" type="number" value={k || ""} required onChange={event => setK(Number(event.target.value))} /></Field>
            <Button type="submit" styleType="primary" busy={busy} disabled={eligible < 3 || !syllabus || !data.adaptionReady}>Run backtest</Button>
          </form>}
      </section>
      {!result?.folds.length ? <Empty icon={BookOpen} title="No evaluable historical folds" actions={<ButtonLink href={`${base}?view=documents`}>Review source papers</ButtonLink>}>
        Backtesting needs approved questions across at least three dated historical paper years and an independently defined syllabus.
      </Empty> : <>
        {result.provider === "Test fixture" && <Notice>Topic classifications for this backtest came from a test fixture.</Notice>}
        <Notice>{result.syllabusBasis ? `Used the ${result.syllabusBasis.toLowerCase()}` : demo ? "Used an independent synthetic historical syllabus" : "Used the available syllabus taxonomy"}
          {result.syllabusYear ? ` (effective ${result.syllabusYear}).` : ". Its effective year was not supplied, so syllabus changes across held-out years could affect validation."}
        </Notice>
        <section className="el-card el-card-pad">
          <header className="el-card-head"><div><h2>Performance by method</h2><p className="el-small el-muted">Mean across {result.folds.length} held-out exam year{result.folds.length === 1 ? "" : "s"} · top {result.k} topics</p></div>
            <div className="el-actions">{result.provider === "Adaption" && <Tag tone="violet">Adaption</Tag>}<Tag>Engine {result.engineVersion}</Tag></div>
          </header>
          <div className="el-table-scroll"><table className="el-table"><thead><tr><th>Method</th><th>Precision@{result.k}</th><th>Recall@{result.k}</th><th>Marks coverage</th><th>Hit rate</th></tr></thead><tbody>
            {result.summary.map(item => <tr key={item.method}><th scope="row">{item.method}</th><td>{percentage(item.precision)}</td><td>{percentage(item.recall)}</td><td>{percentage(item.coverage)}</td><td>{percentage(item.hitRate)}</td></tr>)}
          </tbody></table></div>
        </section>
        <section className="el-card el-card-pad">
          <header className="el-card-head"><h2>Held-out years</h2></header>
          {result.folds.map(fold => <details key={fold.year} className="el-section" style={{ marginBottom: 8 }}><summary><strong>{fold.year}</strong> · Training years {fold.trainingYears.join(", ")}</summary>
            <div className="el-grid" style={{ marginTop: 9 }}><p>Actual topics: {fold.actual.map(id => data.topics.find(topic => topic.id === id)?.title ?? id).join(", ")}</p>
              {fold.methods.map(item => <p key={item.method}><strong>{item.method}</strong> · {item.ids.map(id => data.topics.find(topic => topic.id === id)?.title ?? id).join(", ")} · {percentage(item.precision)} precision</p>)}
            </div>
          </details>)}
          <p className="el-muted el-small">Papers from the same year are held out together.</p>
        </section>
      </>}
    </div>
  </>;
}
