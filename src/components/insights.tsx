"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BookOpen, CalendarDays, ChartNoAxesCombined, ClipboardList, FileStack, ScanLine, Target } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Analysis } from "@/domain/engine";
import { types } from "@/domain/schema";
import { Button, ButtonLink, Dialog, Empty, Field, Notice, Tag, message, percentage, request } from "./ui";
import type { WorkspaceData } from "./workspace-types";

type RankedTopic = Analysis["ranking"][number];
const componentLabels = { frequency: "Historical frequency", syllabus: "Syllabus relevance", recency: "Recency", marks: "Marks weightage", recurrence: "Recurrence" };

export function PageHead({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return <div className="el-page-head"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children && <div className="el-actions">{children}</div>}</div>;
}

export function Priority({ score }: { score: number }) {
  return <Tag tone={score >= 75 ? "violet" : score >= 55 ? "amber" : ""}>{score} / 100</Tag>;
}

function countdown(date?: string) {
  if (!date) return null;
  const today = new Date();
  const utc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((Date.parse(date) - utc) / 86400000);
}

function FrequencyChart({ analysis }: { analysis: Analysis }) {
  const data = [...analysis.ranking].sort((a, b) => b.frequency - a.frequency || b.score - a.score).slice(0, 5).map(topic => ({
    name: topic.title, papers: topic.frequency, short: topic.title.length > 26 ? `${topic.title.slice(0, 24)}…` : topic.title,
  }));
  if (!data.some(item => item.papers > 0)) return <p className="el-muted">No recurring topics in the approved historical sources.</p>;
  return <>
    <div className="el-chart-wrap" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 400, height: 228 }}>
        <BarChart accessibilityLayer={false} data={data} layout="vertical" margin={{ top: 3, right: 14, left: 0, bottom: 2 }} barSize={13}>
          <CartesianGrid stroke="var(--line)" vertical horizontal={false} strokeDasharray="3 4" />
          <XAxis type="number" allowDecimals={false} domain={[0, Math.max(analysis.selected.length, 1)]} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted)" }} />
          <YAxis type="category" dataKey="short" width={145} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted)" }} />
          <Tooltip labelFormatter={(_, payload) => payload[0]?.payload.name ?? ""} contentStyle={{ background: "var(--surface)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: 8 }} cursor={{ fill: "var(--surface-subtle)" }} />
          <Bar dataKey="papers" name="Historical papers" fill="var(--violet)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
    <ul className="sr-only">{data.map(item => <li key={item.name}>{item.name} appears in {item.papers} historical papers.</li>)}</ul>
  </>;
}

function TopicDetails({ topic, base, close, total }: { topic: RankedTopic; base: string; close: () => void; total: number }) {
  return <Dialog title={topic.title} onClose={close}>
    <div className="el-lines">
      <div className="el-actions"><Priority score={topic.score} /><Tag>{topic.strength} evidence</Tag><Tag>{topic.unit}</Tag>{topic.status === "new" && <Tag tone="teal">New syllabus topic</Tag>}</div>
      <p>{topic.frequency} of {total} eligible papers · {topic.occurrences} approved question{topic.occurrences === 1 ? "" : "s"} · {topic.years.length ? topic.years.join(", ") : "No dated appearances"}</p>
      {topic.explanation && <p>{topic.explanation}</p>}
      <section>
        <h3 className="el-block-title">Scoring breakdown</h3>
        <table className="el-table"><thead><tr><th>Component</th><th>Value</th></tr></thead><tbody>
          {Object.entries(topic.component).map(([key, value]) => <tr key={key}><td>{componentLabels[key as keyof typeof componentLabels]}</td><td>{percentage(value)}</td></tr>)}
        </tbody></table>
      </section>
      {topic.formats.length > 0 && <section><h3 className="el-block-title">Question formats</h3><p>{topic.formats.map(([name, count]) => `${name} (${count})`).join(" · ")}</p></section>}
      <section>
        <h3 className="el-block-title">Historical evidence</h3>
        {!topic.evidence.length && <p className="el-muted">No approved historical question is mapped to this topic.</p>}
        {topic.evidence.map(item => <article key={item.id} className="el-doc-row">
          <span className="el-icon-tile neutral"><BookOpen size={16} aria-hidden="true" /></span>
          <div><p>{item.text}</p><p className="el-small el-muted">{item.title} · page {item.page} · {item.marks === null ? "Marks unavailable" : `${item.marks} marks`}</p></div>
          <Link href={`${base}?view=questions&documentId=${item.documentId}`} className="el-link" onClick={close}>Source <ArrowRight size={14} aria-hidden="true" /></Link>
        </article>)}
      </section>
    </div>
  </Dialog>;
}

export function Overview({ data, base, demo, onRun, busy }: { data: WorkspaceData; base: string; demo: boolean; onRun: () => void; busy: boolean }) {
  const analysis = data.analysis?.data;
  const top = analysis?.ranking[0];
  const [selected, setSelected] = useState<RankedTopic>();
  const days = countdown(data.workspace.date);
  const metrics = [
    { icon: FileStack, title: "Papers analysed", value: analysis?.selected.length ?? 0, color: "" },
    { icon: ClipboardList, title: "Questions analysed", value: analysis?.questionCount ?? 0, color: "teal" },
    { icon: Target, title: "Syllabus coverage", value: analysis?.ranking.length ? percentage(analysis.ranking.filter(topic => topic.frequency > 0).length / analysis.ranking.length) : "—", color: "amber" },
    { icon: CalendarDays, title: "Exam countdown", value: days === null ? "—" : days < 0 ? "Passed" : days === 0 ? "Today" : `${days} days`, color: "neutral" },
  ];
  return <>
    <PageHead title={data.workspace.subject} description={[data.workspace.institution, data.workspace.code, data.workspace.examType].filter(Boolean).join(" · ")}>
      <ButtonLink href={`${base}?view=documents`}><FileStack size={16} aria-hidden="true" />{demo ? "View documents" : "Upload papers"}</ButtonLink>
      {demo ? <ButtonLink href={`${base}?view=analysis`} primary><ChartNoAxesCombined size={16} aria-hidden="true" />Explore analysis</ButtonLink>
        : <Button styleType="primary" onClick={onRun} busy={busy} disabled={!data.adaptionReady || data.documents.length === 0}><ChartNoAxesCombined size={16} aria-hidden="true" />Run analysis</Button>}
    </PageHead>
    <div className="el-grid">
      <section className="el-hero">
        <div className="el-hero-text">
          <Tag><ScanLine size={14} aria-hidden="true" />{top ? "Highest revision priority" : "Exam preparation"}</Tag>
          <h2>{top?.title ?? "Build your evidence base."}</h2>
          <p>{top ? `Found in ${top.frequency} of ${analysis?.selected.length} historical papers${top.formats[0] ? ` · Most often assessed as a ${top.formats[0][0].toLowerCase()}` : ""}` : "Add previous papers and your syllabus to see which topics deserve your time."}</p>
          {top ? <button type="button" className="el-link" onClick={() => setSelected(top)}>Inspect the evidence <ArrowRight size={15} aria-hidden="true" /></button>
            : <Link href={`${base}?view=documents`} className="el-link">Open documents <ArrowRight size={15} aria-hidden="true" /></Link>}
        </div>
        <div className="el-hero-art" aria-hidden="true"><span className="el-orbit" /><span className="el-orbit" /><span className="el-orbit" />
          <div className="el-hero-measure">{top ? <><strong>{top.score}</strong><span>of 100</span></> : <ScanLine size={33} />}</div>
        </div>
      </section>
      <div className="el-grid el-metrics">
        {metrics.map(({ icon: Icon, title, value, color }) => <article className="el-card el-metric" key={title}>
          <span className={`el-icon-tile ${color}`}><Icon size={17} aria-hidden="true" /></span>
          <div><p>{title}</p><strong>{value}</strong></div>
        </article>)}
      </div>
      {analysis ? <div className="el-grid el-dashboard-grid">
        <section className="el-card el-card-pad">
          <header className="el-card-head"><div><h2>Topic frequency</h2><p className="el-small el-muted">Appearances across historical papers</p></div><Tag>{analysis.selected.length} papers</Tag></header>
          <FrequencyChart analysis={analysis} />
        </section>
        <section className="el-card el-card-pad">
          <header className="el-card-head"><div><h2>Priority topics</h2><p className="el-small el-muted">Ranked for revision</p></div><Link className="el-link el-small" href={`${base}?view=analysis`}>View all <ArrowRight size={14} aria-hidden="true" /></Link></header>
          <div className="el-rank-list">{analysis.ranking.slice(0, 5).map((topic, index) => <button type="button" className="el-rank-row text-left" key={topic.id} onClick={() => setSelected(topic)}>
            <span className="el-rank-num">{String(index + 1).padStart(2, "0")}</span><span><strong>{topic.title}</strong><small>{topic.unit} · {topic.strength} evidence</small></span><Priority score={topic.score} />
          </button>)}</div>
        </section>
      </div> : <Empty icon={ChartNoAxesCombined} title="Your first analysis" actions={<ButtonLink href={`${base}?view=documents`} primary>Open documents</ButtonLink>}>
        Process your sources and review extracted questions. Your topic rankings and evidence will appear here after analysis.
      </Empty>}
    </div>
    {selected && <TopicDetails topic={selected} base={base} close={() => setSelected(undefined)} total={analysis?.selected.length ?? 0} />}
  </>;
}

function TopicHistory({ analysis }: { analysis: Analysis }) {
  const years = [...new Set(analysis.selected.flatMap(paper => paper.year ? [paper.year] : []))].sort((a, b) => a - b);
  if (!years.length) return <p className="el-muted">Add paper years to see the historical topic grid.</p>;
  return <div className="el-table-scroll" tabIndex={0} role="region" aria-label="Topic appearances by year"><table className="el-table">
    <caption className="sr-only">Topic appearances by examination year</caption>
    <thead><tr><th scope="col">Topic</th>{years.map(year => <th key={year} scope="col">{year}</th>)}</tr></thead>
    <tbody>{analysis.ranking.map(topic => <tr key={topic.id}><th scope="row">{topic.title}</th>{years.map(year => <td key={year}>
      {topic.years.includes(year) ? <Tag tone="violet">Appeared</Tag> : <span aria-label="No approved appearance">—</span>}
    </td>)}</tr>)}</tbody>
  </table></div>;
}

function SignalSummary({ analysis }: { analysis: Analysis }) {
  const unitMarks = new Map<string, number>();
  const formats = new Map<string, number>();
  analysis.ranking.forEach(topic => {
    if (topic.component.marks !== null) unitMarks.set(topic.unit, (unitMarks.get(topic.unit) ?? 0) + topic.component.marks);
    topic.formats.forEach(([name, count]) => formats.set(name, (formats.get(name) ?? 0) + count));
  });
  const signals = [
    { title: "Historical marks by unit", note: "Sum of estimated topic marks shares. Papers with unavailable marks can differ by topic.", values: [...unitMarks].map(([name, value]) => ({ name, value, label: percentage(value) })) },
    { title: "Question formats", note: "Counts are topic associations. A question may contribute to more than one topic.", values: [...formats].map(([name, value]) => ({ name, value, label: String(value) })) },
  ];
  return <div className="el-grid el-dashboard-grid">{signals.map(signal => {
    const ordered = signal.values.filter(item => item.value > 0).sort((a, b) => b.value - a.value);
    return <section className="el-card el-card-pad" key={signal.title}>
      <header className="el-card-head"><div><h2>{signal.title}</h2><p className="el-small el-muted">{signal.note}</p></div></header>
      {ordered.length ? <div className="el-compact-list">{ordered.map(item => <div className="el-compact-list" key={item.name} style={{ gap: 4 }}>
        <div className="el-job-layout"><span>{item.name}</span><strong>{item.label}</strong></div>
        <progress className="el-progress" aria-hidden="true" max={ordered[0].value} value={item.value} />
      </div>)}</div> : <p className="el-muted">No eligible marks or formats have been recorded yet.</p>}
    </section>;
  })}</div>;
}

function MarksTrend({ analysis }: { analysis: Analysis }) {
  const known = analysis.selected.flatMap(paper => paper.year && paper.marks ? [{ year: paper.year, marks: paper.marks }] : []);
  const points = [...Map.groupBy(known, paper => paper.year)].sort(([a], [b]) => a - b).map(([year, papers]) => ({
    year, marks: Math.round(10 * papers.reduce((sum, paper) => sum + paper.marks, 0) / papers.length) / 10,
  }));
  return <section className="el-card el-card-pad">
    <header className="el-card-head"><div><h2>Historical paper marks</h2><p className="el-small el-muted">Average maximum marks recorded for each exam year</p></div></header>
    {points.length > 1 ? <>
      <div className="el-chart-wrap" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 400, height: 228 }}>
          <LineChart accessibilityLayer={false} data={points} margin={{ top: 8, right: 18, left: 0, bottom: 3 }}>
            <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
            <XAxis dataKey="year" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted)" }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} tick={{ fontSize: 11, fill: "var(--muted)" }} />
            <Tooltip contentStyle={{ background: "var(--surface)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: 8 }} />
            <Line dataKey="marks" name="Maximum marks" stroke="var(--violet)" strokeWidth={2} dot={{ r: 4, fill: "var(--violet)" }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul className="sr-only">{points.map(point => <li key={point.year}>{point.year} averaged {point.marks} maximum marks per paper.</li>)}</ul>
    </> : <p className="el-muted">Enter maximum marks for papers in at least two years to see a trend.</p>}
  </section>;
}

export function AnalysisView({ data, base, api, demo, onRun, busy }: { data: WorkspaceData; base: string; api: string; demo: boolean; onRun: () => void; busy: boolean }) {
  const [version, setVersion] = useState("");
  const [archived, setArchived] = useState<WorkspaceData["analysis"]>();
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [unit, setUnit] = useState("");
  const [year, setYear] = useState("");
  const [format, setFormat] = useState("");
  const [examType, setExamType] = useState("");
  const [topicQuery, setTopicQuery] = useState("");
  const [level, setLevel] = useState("");
  const [marks, setMarks] = useState("");
  const [selected, setSelected] = useState<RankedTopic>();
  const history = data.analyses ?? [];
  const current = archived?._id === version ? archived : data.analysis;
  async function loadVersion(id: string) {
    setHistoryError("");
    if (!id || id === data.analysis?._id) { setVersion(""); return; }
    setHistoryBusy(true);
    try {
      const { analysis } = await request<{ analysis: WorkspaceData["analysis"] }>(`${api}/analyses/${id}`);
      setArchived(analysis);
      setVersion(id);
    } catch (error) { setHistoryError(message(error)); }
    finally { setHistoryBusy(false); }
  }
  const analysis = current?.data;
  const rankings = analysis?.ranking.filter(topic => (!unit || topic.unit === unit)
    && (!topicQuery || topic.title.toLocaleLowerCase().includes(topicQuery.toLocaleLowerCase()))
    && (!year || topic.years.includes(Number(year)))
    && (!format || topic.formats.some(([type]) => type === format))
    && (!marks || topic.evidence.some(item => item.marks !== null && item.marks >= Number(marks)))
    && (!examType || topic.evidence.some(item => data.documents.some(doc => doc._id === item.documentId && doc.examType === examType)))
    && (!level || (level === "high" ? topic.score >= 75 : level === "medium" ? topic.score >= 55 && topic.score < 75 : topic.score < 55))) ?? [];
  const examTypes = [...new Set(data.documents.flatMap(doc => doc.examType ? [doc.examType] : []))];
  return <>
    <PageHead title="Analysis" description="Revision priorities and the historical evidence behind them.">
      {!demo && <Button styleType="primary" onClick={onRun} busy={busy} disabled={!data.adaptionReady || !data.documents.length}><ChartNoAxesCombined size={17} aria-hidden="true" />Run analysis</Button>}
    </PageHead>
    {!analysis ? <Empty icon={ChartNoAxesCombined} title="No analysis yet" actions={<ButtonLink href={`${base}?view=documents`}>Review documents</ButtonLink>}>Process at least one historical paper to calculate topic priorities.</Empty>
      : <div className="el-grid">
        {!demo && current?.revision !== data.workspace.revision && <Notice tone="warning">This analysis reflects an earlier version of the workspace. Run analysis to apply recent source and review changes.</Notice>}
        {analysis.inferred && <Notice tone="warning">This analysis uses a provisional topic taxonomy inferred from historical questions. Add the current syllabus to check coverage and topic eligibility.</Notice>}
        {analysis.provider === "Test fixture" && <Notice>Academic classifications in this analysis came from a test fixture.</Notice>}
        {analysis.sessions < 3 && <Notice tone="warning">Limited historical evidence. Topic rankings can change substantially as you add distinct examination sessions.</Notice>}
        {analysis.duplicates.length > 0 && <Notice tone="warning">{analysis.duplicates.length} probable duplicate paper{analysis.duplicates.length === 1 ? " was" : "s were"} excluded from the historical counts.</Notice>}
        {historyError && <Notice tone="error">{historyError}</Notice>}
        <section className="el-card el-card-pad">
          <header className="el-card-head"><div><h2>Topic rankings</h2><p className="el-muted el-small">Scores indicate revision priority. Evidence strength describes historical support.</p></div>
            <div className="el-actions">{analysis.provider === "Adaption" && <Tag tone="violet">Adaption</Tag>}<Tag>Engine {analysis.engineVersion}</Tag></div>
          </header>
          <div className="el-filter-row">
            {history.length > 1 && <Field label="Saved analysis"><select className="el-input" value={version} disabled={historyBusy} onChange={event => { void loadVersion(event.target.value); }}>
              <option value="">{historyBusy ? "Loading analysis…" : "Latest"}</option>{history.filter(item => item._id !== data.analysis?._id).map(item => <option key={item._id} value={item._id}>{item.createdAt?.slice(0, 10) ?? `Workspace revision ${item.revision}`}</option>)}
            </select></Field>}
            <Field label="Find a topic"><input className="el-input" type="search" value={topicQuery} onChange={event => setTopicQuery(event.target.value)} /></Field>
            <Field label="Unit"><select className="el-input" value={unit} onChange={event => setUnit(event.target.value)}><option value="">All units</option>{[...new Set(analysis.ranking.map(topic => topic.unit))].map(item => <option key={item}>{item}</option>)}</select></Field>
            <Field label="Year"><select className="el-input" value={year} onChange={event => setYear(event.target.value)}><option value="">All years</option>{[...new Set(analysis.selected.flatMap(paper => paper.year ? [paper.year] : []))].sort().map(item => <option key={item}>{item}</option>)}</select></Field>
            <Field label="Question format"><select className="el-input" value={format} onChange={event => setFormat(event.target.value)}><option value="">All formats</option>{types.map(item => <option key={item}>{item}</option>)}</select></Field>
            <Field label="Priority"><select className="el-input" value={level} onChange={event => setLevel(event.target.value)}><option value="">All levels</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Lower</option></select></Field>
            <Field label="Minimum marks"><input className="el-input" type="number" min="0" inputMode="decimal" placeholder="Any" value={marks} onChange={event => setMarks(event.target.value)} /></Field>
            {examTypes.length > 0 && <Field label="Exam type"><select className="el-input" value={examType} onChange={event => setExamType(event.target.value)}><option value="">All exam types</option>{examTypes.map(item => <option key={item}>{item}</option>)}</select></Field>}
          </div>
          <div className="el-table-scroll" tabIndex={0} role="region" aria-label="Ranked topics"><table className="el-table" style={{ marginTop: 10 }}><thead><tr><th>Topic</th><th>Score</th><th>Papers</th><th>Evidence strength</th><th /></tr></thead><tbody>
            {rankings.map(topic => <tr key={topic.id}><td><strong>{topic.title}</strong><br /><span className="el-muted el-small">{topic.unit}</span>{topic.status === "new" && <><br /><Tag tone="teal">New topic</Tag></>}</td><td><Priority score={topic.score} /></td><td>{topic.frequency} / {analysis.selected.length}</td><td>{topic.strength}</td><td><Button onClick={() => setSelected(topic)} aria-label={`Evidence for ${topic.title}`}>Evidence</Button></td></tr>)}
          </tbody></table></div>
          {!rankings.length && <p className="el-muted">No topics match the selected filters.</p>}
        </section>
        <div className="el-grid el-dashboard-grid">
          <section className="el-card el-card-pad"><header className="el-card-head"><h2>Topic frequency</h2></header><FrequencyChart analysis={analysis} /></section>
          <section className="el-card el-card-pad"><header className="el-card-head"><h2>Historical exam structure</h2></header>
            {analysis.patternGuidance && <p className="el-muted el-small">{analysis.patternGuidance}</p>}
            <div className="el-table-scroll" tabIndex={0} role="region" aria-label="Historical exam structures"><table className="el-table"><thead><tr><th>Paper</th><th>Marks</th><th>Duration</th><th>Questions</th></tr></thead><tbody>
              {[...analysis.selected].sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity)).map(paper => <tr key={paper.id}><td>{paper.title}</td><td>{paper.marks ?? "—"}</td><td>{paper.duration ? `${paper.duration} min` : "—"}</td><td>{paper.questions}</td></tr>)}
            </tbody></table></div>
          </section>
        </div>
        <SignalSummary analysis={analysis} />
        <MarksTrend analysis={analysis} />
        <section className="el-card el-card-pad"><header className="el-card-head"><h2>Topic history</h2></header><TopicHistory analysis={analysis} /></section>
      </div>}
    {selected && <TopicDetails topic={selected} base={base} close={() => setSelected(undefined)} total={analysis?.selected.length ?? 0} />}
  </>;
}
