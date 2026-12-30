import { mockInput, type Paper, type Question, type Topic, type MockInput, type PlanInput } from "./schema";

export const engineVersion = "1.0.0";
export const defaultWeights = { frequency: .35, syllabus: .25, recency: .15, marks: .15, recurrence: .10 };
export type Weights = typeof defaultWeights;
export const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;

const fingerprint = (paper: Paper) => new Set(paper.questions.map(q => normalize(q.original)).filter(Boolean));
const hasApprovedQuestions = (paper: Paper) => paper.questions.some(q => q.status === "approved");

function overlaps(a: Set<string>, b: Set<string>) {
  const intersection = [...a].filter(key => b.has(key)).length;
  return intersection > 0 && intersection / (a.size + b.size - intersection) >= .88;
}

export function distinctPapers(papers: Paper[]) {
  const selected: Paper[] = [], duplicates: string[] = [];
  const fingerprints: Set<string>[] = [];
  for (const paper of [...papers].sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity) || a.id.localeCompare(b.id))) {
    const current = fingerprint(paper);
    if (fingerprints.some(existing => overlaps(existing, current))) {
      duplicates.push(paper.id);
    } else {
      selected.push(paper);
      fingerprints.push(current);
    }
  }
  return { selected, duplicates };
}

function markData(paper: Paper) {
  const approved = paper.questions.filter(q => q.status === "approved");
  const groupSize = new Map<string, number>();
  for (const q of paper.questions) {
    if (q.optionalGroup) groupSize.set(q.optionalGroup, (groupSize.get(q.optionalGroup) ?? 0) + 1);
  }
  const adjusted = (q: Question) => q.marks === null || (q.optionalGroup && q.required === null)
    ? null : q.marks * (q.optionalGroup ? Math.min(1, (q.required ?? 0) / (groupSize.get(q.optionalGroup) ?? 1)) : 1);
  const marks = approved.map(q => ({ q, value: adjusted(q) }));
  const complete = paper.questions.length === approved.length && marks.every(x => x.value !== null);
  const total = paper.marks ?? (complete ? marks.reduce((sum, x) => sum + (x.value ?? 0), 0) : 0);
  return { approved, marks, total };
}

export function analyze(papers: Paper[], topics: Topic[], weights = defaultWeights, halfLife = 3) {
  const { selected, duplicates } = distinctPapers(papers.filter(hasApprovedQuestions));
  // Each known session has one vote. Variants inside a session contribute equally.
  const buckets = new Map<string, Paper[]>();
  for (const paper of selected) {
    const key = paper.year ? `${paper.year}:${normalize(paper.session ?? "")}` : paper.id;
    buckets.set(key, [...(buckets.get(key) ?? []), paper]);
  }
  const sessions = [...buckets.values()];
  const dated = sessions.filter(s => s[0].year);
  const latest = Math.max(...dated.map(s => s[0].year ?? 0));
  const data = new Map(selected.map(p => [p.id, markData(p)]));
  const active = topics.filter(t => t.status !== "removed");
  const officialMax = Math.max(0, ...active.map(t => t.weight ?? 0));
  const ranking = active.map(topic => {
    const evidence = selected.flatMap(p => (data.get(p.id)?.approved ?? []).filter(q => q.topicIds.includes(topic.id)).map(q => ({
      id: q.id, documentId: p.id, title: p.title, page: q.page, year: p.year, text: q.text,
      marks: q.marks, type: q.type, groupId: q.groupId,
    })));
    const hitIds = new Set(evidence.map(q => q.documentId));
    const occurrence = (s: Paper[]) => mean(s.map(p => Number(hitIds.has(p.id))));
    const decay = (s: Paper[]) => 2 ** (-(latest - (s[0].year ?? latest)) / halfLife);
    const eligibleMarks = sessions.map(s => s.flatMap(p => {
      const d = data.get(p.id)!;
      if (!d.total || d.marks.some(({ q, value }) => q.topicIds.includes(topic.id) && value === null)) return [];
      const allocated = d.marks.reduce((sum, { q, value }) => sum + (q.topicIds.includes(topic.id) ? (value ?? 0) / q.topicIds.length : 0), 0);
      return [Math.min(1, allocated / d.total)];
    })).filter(s => s.length);
    const formats = Object.entries(evidence.reduce<Record<string, number>>((counts, q) => {
      counts[q.type] = (counts[q.type] ?? 0) + 1;
      return counts;
    }, {})).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const component: Record<keyof Weights, number | null> = {
      frequency: sessions.length ? mean(sessions.map(occurrence)) : null,
      syllabus: topic.weight !== null && officialMax ? topic.weight / officialMax : 1,
      recency: dated.length ? dated.reduce((sum, s) => sum + decay(s) * occurrence(s), 0) / dated.reduce((sum, s) => sum + decay(s), 0) : null,
      marks: eligibleMarks.length ? mean(eligibleMarks.map(mean)) : null,
      recurrence: dated.length >= 4 && evidence.length ? mean(dated.map(s => Number(s.some(p => p.questions.some(q => q.status === "approved" && q.topicIds.includes(topic.id) && q.type === formats[0]?.[0]))))) : null,
    };
    if (topic.status === "new" && !hitIds.size) {
      component.frequency = null;
      component.recency = null;
      component.marks = null;
    }
    const applicable = (Object.keys(weights) as (keyof Weights)[]).filter(key => component[key] !== null && weights[key] > 0);
    const score = applicable.length ? Math.round(100 * applicable.reduce((sum, key) => sum + (component[key] ?? 0) * weights[key], 0) / applicable.reduce((sum, key) => sum + weights[key], 0)) : 0;
    const supporting = dated.filter(s => occurrence(s) > 0).length;
    const strength = !hitIds.size ? "Insufficient" : dated.length >= 6 && supporting >= 4 ? "Strong" : dated.length >= 3 && supporting >= 2 ? "Moderate" : "Limited";
    return { ...topic, score, strength, component, frequency: hitIds.size, occurrences: evidence.length,
      years: [...new Set(evidence.flatMap(q => q.year ? [q.year] : []))].sort((a, b) => a - b),
      formats, evidence: evidence.slice(0, 30), explanation: "" };
  }).sort((a, b) => b.score - a.score || b.frequency - a.frequency || a.title.localeCompare(b.title));
  return { ranking, selected: selected.map(p => ({ id: p.id, title: p.title, year: p.year, session: p.session, marks: p.marks, duration: p.duration, questions: data.get(p.id)!.approved.length })),
    duplicates, sessions: sessions.length, questionCount: selected.reduce((sum, p) => sum + data.get(p.id)!.approved.length, 0),
    weights, halfLife, engineVersion };
}

export type Analysis = ReturnType<typeof analyze>;

const backtestMethods = ["Hybrid", "Frequency", "Recency", "Random"] as const;
type BacktestMethod = typeof backtestMethods[number];
type BacktestSelection = { method: BacktestMethod; ids: string[] };
type BacktestMetrics = { precision: number; recall: number; coverage: number | null; hitRate: number };

export type FrozenBacktestFold = {
  year: number;
  trainingYears: number[];
  trainingFingerprints: Set<string>[];
  topicIds: Set<string>;
  predictions: BacktestSelection[];
};

export type BacktestFold = {
  year: number;
  trainingYears: number[];
  heldOut: string[];
  actual: string[];
  methods: (BacktestSelection & BacktestMetrics)[];
};

function historicalSyllabus(topics: Topic[]): Topic[] {
  return topics.filter(t => t.status !== "removed").map(t => ({ ...t, status: "current" }));
}

export function prepareBacktestFold(trainingPapers: Paper[], independentTopics: Topic[], year: number, k: number, syllabusYear?: number): FrozenBacktestFold | null {
  if (syllabusYear && syllabusYear > year) return null;
  const topics = historicalSyllabus(independentTopics);
  const evaluatedK = Math.min(k, topics.length);
  const train = distinctPapers(trainingPapers.filter(p => p.year && p.year < year && hasApprovedQuestions(p))).selected;
  const trainingYears = [...new Set(train.flatMap(p => p.year ? [p.year] : []))];
  if (trainingYears.length < 2 || evaluatedK < 1) return null;

  const ranked = analyze(train, topics).ranking;
  let seed = year;
  const random = ranked.map(t => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return { t, seed };
  }).sort((a, b) => a.seed - b.seed).map(x => x.t);
  const order = {
    Hybrid: ranked,
    Frequency: [...ranked].sort((a, b) => (b.component.frequency ?? 0) - (a.component.frequency ?? 0) || a.id.localeCompare(b.id)),
    Recency: [...ranked].sort((a, b) => (b.component.recency ?? 0) - (a.component.recency ?? 0) || a.id.localeCompare(b.id)),
    Random: random,
  };
  return {
    year, trainingYears, trainingFingerprints: train.map(fingerprint), topicIds: new Set(topics.map(t => t.id)),
    predictions: backtestMethods.map(method => ({ method, ids: order[method].slice(0, evaluatedK).map(t => t.id) })),
  };
}

export function evaluateBacktestFold(frozen: FrozenBacktestFold, heldOutPapers: Paper[]): BacktestFold | null {
  const test = distinctPapers(heldOutPapers.filter(p => {
    if (p.year !== frozen.year || !hasApprovedQuestions(p)) return false;
    const heldOutFingerprint = fingerprint(p);
    return !frozen.trainingFingerprints.some(earlier => overlaps(earlier, heldOutFingerprint));
  })).selected;
  if (!test.length) return null;
  const actual = new Set(test.flatMap(p => p.questions.filter(q => q.status === "approved").flatMap(q => q.topicIds.filter(id => frozen.topicIds.has(id)))));
  if (!actual.size) return null;
  const testMarks = test.flatMap(p => markData(p).marks).filter(x => x.value !== null);
  const denominator = testMarks.reduce((sum, x) => sum + (x.value ?? 0), 0);
  return {
    year: frozen.year, trainingYears: frozen.trainingYears, heldOut: test.map(p => p.id), actual: [...actual],
    methods: frozen.predictions.map(({ method, ids }) => {
      const hits = ids.filter(id => actual.has(id)).length;
      const matchedMarks = testMarks.reduce((sum, { q, value }) => sum + (q.topicIds.length ? (value ?? 0) * q.topicIds.filter(id => ids.includes(id)).length / q.topicIds.length : 0), 0);
      return { method, ids, precision: hits / ids.length, recall: hits / actual.size, coverage: denominator ? matchedMarks / denominator : null, hitRate: Number(hits > 0) };
    }),
  };
}

export function summarizeBacktest(folds: BacktestFold[], independentTopics: Topic[], k: number, syllabusYear?: number) {
  const evaluatedK = Math.min(k, historicalSyllabus(independentTopics).length);
  const summary = backtestMethods.map(method => {
    const values = folds.flatMap(f => f.methods.filter(m => m.method === method));
    const coverage = values.flatMap(m => m.coverage === null ? [] : [m.coverage]);
    return { method, precision: mean(values.map(x => x.precision)), recall: mean(values.map(x => x.recall)), coverage: coverage.length ? mean(coverage) : null, hitRate: mean(values.map(x => x.hitRate)) };
  });
  return { k: evaluatedK, folds, summary, engineVersion, weights: defaultWeights, syllabusYear };
}

export type Backtest = ReturnType<typeof summarizeBacktest>;

export function backtest(papers: Paper[], independentTopics: Topic[], k: number, syllabusYear?: number): Backtest {
  // Partition on dates before handing each stage access to its paper set.
  const years = [...new Set(papers.flatMap(p => p.year ? [p.year] : []))].sort((a, b) => a - b);
  const folds = years.flatMap(year => {
    const train = papers.filter(p => p.year && p.year < year);
    const frozen = prepareBacktestFold(train, independentTopics, year, k, syllabusYear);
    if (!frozen) return [];
    const fold = evaluateBacktestFold(frozen, papers.filter(p => p.year === year));
    return fold ? [fold] : [];
  });
  return summarizeBacktest(folds, independentTopics, k, syllabusYear);
}

type MockStructure = Pick<MockInput, "marks" | "duration" | "sections">;

function paperStructure(paper: Paper): MockStructure | null {
  const groups = new Map<string, { title: string; questions: Question[] }>();
  for (const question of paper.questions) {
    const title = question.section?.trim();
    if (!title || !normalize(title) || question.status !== "approved" || question.parentNumber) return null;
    const key = normalize(title);
    const group = groups.get(key) ?? { title, questions: [] };
    group.questions.push(question);
    groups.set(key, group);
  }

  const sections: MockInput["sections"] = [];
  const choices = new Set<string>();
  for (const { title, questions } of groups.values()) {
    const { type, marks, optionalGroup, required } = questions[0];
    const offered = questions.length;
    if (marks === null || questions.some(q => q.type !== type || q.marks !== marks || q.optionalGroup !== optionalGroup || q.required !== required)) return null;
    if (optionalGroup) {
      if (choices.has(optionalGroup) || required === null || required >= offered) return null;
      choices.add(optionalGroup);
    } else if (required !== null) {
      return null;
    }
    sections.push({ title, type, marks, offered, attempt: required ?? offered });
  }

  const result = mockInput.safeParse({ marks: paper.marks, duration: paper.duration, sections, difficulty: "intermediate" });
  if (!result.success) return null;
  return { marks: result.data.marks, duration: result.data.duration, sections: result.data.sections };
}

function structureKey(structure: MockStructure) {
  return JSON.stringify([structure.marks, structure.duration, structure.sections.map(section => ({
    ...section, title: normalize(section.title),
  }))]);
}

export function inferMockStructure(papers: Paper[]): (MockStructure & { support: number }) | null {
  const dated = distinctPapers(papers.filter(p => Number.isInteger(p.year))).selected;
  const namedYears = new Set(dated.filter(p => normalize(p.session ?? "")).map(p => p.year));
  const sessions = new Map<string, Paper[]>();
  for (const paper of dated) {
    const session = normalize(paper.session ?? "");
    if (!session && namedYears.has(paper.year)) continue;
    const key = `${paper.year}:${session}`;
    sessions.set(key, [...(sessions.get(key) ?? []), paper]);
  }

  const candidates = new Map<string, MockStructure & { support: number }>();
  for (const variants of sessions.values()) {
    const structures = variants.map(paperStructure);
    const first = structures[0];
    if (!first) continue;
    const key = structureKey(first);
    if (structures.some(structure => !structure || structureKey(structure) !== key)) continue;
    const candidate = candidates.get(key);
    candidates.set(key, { ...first, support: (candidate?.support ?? 0) + 1 });
  }

  for (const candidate of candidates.values()) {
    if (candidate.support >= 2 && candidate.support * 2 > sessions.size) return candidate;
  }
  return null;
}

export type MockQuestion = { text: string; topicId: string; type: string };
export type MockSection = MockInput["sections"][number] & { questions: (MockQuestion & { number: number })[] };
export function validateSection(section: MockInput["sections"][number], questions: MockQuestion[], topicIds: Set<string>, existing: Set<string>) {
  if (questions.length !== section.offered) return false;
  const seen = new Set(existing);
  for (const question of questions) {
    const key = normalize(question.text);
    if (!key || seen.has(key) || !topicIds.has(question.topicId) || question.type !== section.type) return false;
    seen.add(key);
  }
  return true;
}

export type Task = { id: string; day: number; title: string; minutes: number; kind: "Study" | "Practice" | "Mock" | "Review"; guidance?: string; done: boolean };
export function allocatePlan(topics: Analysis["ranking"], { days, minutes }: PlanInput, status: Record<string, number> = {}) {
  const ordered = [...topics].sort((a, b) => b.score + (status[b.id] ?? 0) - a.score - (status[a.id] ?? 0));
  if (!ordered.length) return [];
  const tasks: Task[] = [];
  let index = 0;
  for (let day = 1; day <= days; day++) {
    const studyTime = Math.ceil(minutes * .7);
    const slots = Math.min(ordered.length, Math.max(1, Math.floor(studyTime / 15)));
    for (let slot = 0; slot < slots; slot++) {
      const topic = ordered[index++ % ordered.length];
      tasks.push({ id: `${day}-${slot}`, day, title: topic.title, minutes: Math.floor(studyTime / slots) + Number(slot < studyTime % slots), kind: "Study", done: false });
    }
    const kind = day === days ? "Review" : day === days - 1 ? "Mock" : "Practice";
    tasks.push({ id: `${day}-practice`, day, title: kind === "Review" ? "Final recall and error review" : kind === "Mock" ? "Timed mock or section drill" : "Source question practice", minutes: minutes - studyTime, kind, done: false });
  }
  return tasks;
}
