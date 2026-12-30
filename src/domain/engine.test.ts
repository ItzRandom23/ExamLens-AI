import { describe, expect, it } from "vitest";
import { allocatePlan, analyze, backtest, distinctPapers, evaluateBacktestFold, inferMockStructure, normalize, prepareBacktestFold, summarizeBacktest, validateSection } from "./engine";
import { demoAnalysis, demoBacktest, demoHistoricalTopics, demoMock, demoPapers, demoTopics } from "./demo";
import { extractedSchema, mockInput, type Paper, type Question, type Topic } from "./schema";

const topicA: Topic = { id: "a", title: "Topic A", unit: "Unit 1", status: "current", weight: null };
const topicB: Topic = { id: "b", title: "Topic B", unit: "Unit 1", status: "current", weight: null };

function paper(id: string, year: number | undefined, questions: (Partial<Question> & { text: string })[], marks?: number, session?: string): Paper {
  return {
    id, title: id, year, session, marks,
    questions: questions.map(({ text, ...fields }, index) => ({
      id: `${id}-${index}`, page: 1, documentId: id, number: String(index + 1),
      original: text, text, marks: 10, section: "A", type: "Short answer",
      optionalGroup: null, required: null, difficulty: "intermediate",
      concept: "Topic A", topicIds: ["a"], status: "approved", ...fields,
    })),
  };
}

describe("historical evidence", () => {
  it("counts distinct papers separately from repeated questions and balances session variants", () => {
    const result = analyze([
      paper("A", 2020, [{ text: "Describe the algorithm" }, { text: "Trace the algorithm" }], 20, "December"),
      paper("B", 2020, [{ text: "Analyse the other approach", topicIds: ["b"] }], 10, "December"),
      paper("C", 2024, [{ text: "Illustrate the alternative", topicIds: ["b"] }], 10, "May"),
    ], [topicA, topicB]);
    const first = result.ranking.find(topic => topic.id === "a");
    expect(result.sessions).toBe(2);
    expect(first).toMatchObject({ frequency: 1, occurrences: 2, component: { frequency: 0.25 } });
  });

  it("deduplicates nested wording differences only when normalized paper overlap reaches the threshold", () => {
    const questions = Array.from({ length: 10 }, (_, index) => ({ text: `Describe scenario ${index}.` }));
    const original = paper("original", 2021, questions);
    const copy = paper("copy", 2022, questions.map(item => ({ text: item.text.toUpperCase() + "!" })));
    const probable = paper("probable", 2023, [...questions, { text: "Discuss the advanced application." }]);
    const related = paper("related", 2024, [...questions.slice(0, 8), { text: "What are the consequences?" }]);
    const result = distinctPapers([related, probable, copy, original]);
    expect(result.selected.map(item => item.id)).toEqual(["original", "related"]);
    expect(result.duplicates).toEqual(["copy", "probable"]);
  });

  it("applies half-life to dated evidence and retains undated frequency", () => {
    const result = analyze([
      paper("Old", 2020, [{ text: "Describe topic A" }]),
      paper("Recent", 2023, [{ text: "Summarise topic B", topicIds: ["b"] }]),
      paper("Undated", undefined, [{ text: "Apply topic A" }]),
    ], [topicA, topicB]);
    const a = result.ranking.find(topic => topic.id === "a");
    const b = result.ranking.find(topic => topic.id === "b");
    expect(a?.component.frequency).toBeCloseTo(2 / 3);
    expect(a?.component.recency).toBeCloseTo(1 / 3);
    expect(b?.component.recency).toBeCloseTo(2 / 3);
  });

  it("normalizes each exam by its own maximum and allocates optional marks across topics", () => {
    const first = paper("Short", 2021, [
      { text: "Trace both algorithms", topicIds: ["a", "b"], optionalGroup: "or", required: 1, marks: 20 },
      { text: "Outline a separate approach", topicIds: ["b"], optionalGroup: "or", required: 1, marks: 20 },
    ], 20);
    const second = paper("Long", 2022, [
      { text: "Derive the first result", topicIds: ["a"], marks: 20 },
      { text: "Illustrate the second result", topicIds: ["b"], marks: 60 },
    ], 80);
    const result = analyze([first, second], [topicA, topicB]);
    expect(result.ranking.find(topic => topic.id === "a")?.component.marks).toBeCloseTo(0.25);
    expect(result.ranking.find(topic => topic.id === "b")?.component.marks).toBeCloseTo(0.75);
  });

  it("omits incomplete marks and recency signals without excluding the source question", () => {
    const result = analyze([paper("Undated", undefined, [{ text: "Explain this concept", marks: null }])], [topicA]);
    expect(result.questionCount).toBe(1);
    expect(result.ranking[0]).toMatchObject({
      frequency: 1, score: 100, strength: "Limited",
      component: { marks: null, recency: null, recurrence: null },
      evidence: [{ marks: null }],
    });
  });

  it("keeps new topics eligible without recency or marks penalties and removes retired topics from ranking", () => {
    const result = analyze([paper("First", 2021, [
      { text: "Describe A" },
      { text: "Discuss the earlier syllabus", topicIds: ["retired"] },
    ])], [
      topicA,
      { ...topicB, status: "new" },
      { ...topicB, id: "retired", status: "removed" },
    ]);
    expect(result.ranking.map(topic => topic.id)).not.toContain("retired");
    expect(result.ranking.find(topic => topic.id === "b")).toMatchObject({
      strength: "Insufficient", component: { frequency: null, recency: null, marks: null },
    });
  });

  it("bounds scores and excludes review or excluded questions from eligible paper and topic evidence", () => {
    const result = analyze([...demoPapers, paper("Excluded", 2029, [
      { text: "Retired content", status: "excluded" }, { text: "Unsourced content", status: "review" },
    ])], demoTopics);
    expect(result.selected).toHaveLength(6);
    expect(result.questionCount).toBe(41);
    expect(result.ranking.every(topic => topic.score >= 0 && topic.score <= 100)).toBe(true);
    expect(result.ranking.find(topic => topic.id === "cpu-scheduling")).toMatchObject({ strength: "Strong", frequency: 6 });
  });
});

describe("historical validation", () => {
  it("uses only preceding years and an independently dated taxonomy", () => {
    expect(demoBacktest.folds.map(fold => fold.year)).toEqual([2021, 2022, 2024, 2025]);
    for (const fold of demoBacktest.folds) {
      expect(fold.trainingYears.every(year => year !== undefined && year < fold.year)).toBe(true);
      expect(fold.methods.every(method => method.ids.length === 5)).toBe(true);
      expect(fold.methods.flatMap(method => method.ids)).not.toContain("containers");
    }
    expect(backtest(demoPapers, demoHistoricalTopics, 5, 2025).folds.map(fold => fold.year)).toEqual([2025]);
    expect(backtest(demoPapers, demoHistoricalTopics, 5, 2026).folds).toHaveLength(0);
  });

  it("freezes all method rankings before reading held-out topics", () => {
    const edited = demoPapers.map(paper => paper.year === 2025 ? {
      ...paper,
      questions: paper.questions.map(q => ({ ...q, topicIds: ["batch-systems"] })),
    } : paper);
    const changed = backtest(edited, demoHistoricalTopics, 5, 2018).folds.at(-1)!;
    const previous = demoBacktest.folds.at(-1)!;
    expect(changed.actual).toEqual(["batch-systems"]);
    expect(changed.methods.map(({ method, ids }) => ({ method, ids }))).toEqual(previous.methods.map(({ method, ids }) => ({ method, ids })));
    expect(changed.methods.find(method => method.method === "Hybrid")?.recall).not.toBe(previous.methods.find(method => method.method === "Hybrid")?.recall);
  });

  it("allows a worker to freeze a specific fold before requesting or classifying its held-out paper", () => {
    const year = 2025;
    const training = demoPapers.filter(paper => (paper.year ?? Infinity) < year);
    const frozen = prepareBacktestFold(training, demoHistoricalTopics, year, 5, 2018);
    expect(frozen?.trainingYears).toEqual([2019, 2020, 2021, 2022, 2024]);
    const fold = evaluateBacktestFold(frozen!, demoPapers.filter(paper => paper.year === year));
    expect(fold).toEqual(demoBacktest.folds.at(-1));
    expect(summarizeBacktest([fold!], demoHistoricalTopics, 5, 2018).summary.map(method => method.precision))
      .toEqual(fold!.methods.map(method => method.precision));
  });

  it("discards an exact copied hold-out after freezing the eligible training set", () => {
    const source = demoPapers[2];
    const copied = { ...source, id: "duplicate", year: 2023, questions: [...source.questions].reverse() };
    const result = backtest([...demoPapers, copied], demoHistoricalTopics, 5, 2018);
    expect(result.folds.map(fold => fold.year)).not.toContain(2023);
  });

  it("discards a near-copy hold-out without changing rankings for independent papers in that year", () => {
    const originals = Array.from({ length: 10 }, (_, index) => ({ text: `Solve the original case numbered ${index}` }));
    const previous = paper("earlier", 2020, originals);
    const other = paper("independent", 2021, [{ text: "Define the second symbol", topicIds: ["b"] }]);
    const heldOut = paper("independent-holdout", 2022, [{ text: "Choose the more suitable algorithm" }]);
    const nearCopy = paper("copied", 2022, [...originals, { text: "Give an additional definition" }]);
    const clean = backtest([previous, other, heldOut], [topicA, topicB], 1).folds;
    expect(clean[0].heldOut).toEqual(["independent-holdout"]);
    expect(backtest([previous, other, heldOut, nearCopy], [topicA, topicB], 1).folds).toEqual(clean);
  });

  it("requires approved questions from at least two training years", () => {
    const first = paper("first", 2020, [{ text: "Define the first concept" }]);
    const second = paper("review", 2021, [{ text: "Incomplete source", status: "review" }]);
    const third = paper("last", 2022, [{ text: "Explain the second concept", topicIds: ["b"] }]);
    expect(backtest([first, second, third], [topicA, topicB], 1).folds).toEqual([]);
  });
});

describe("practice papers and study plans", () => {
  it("validates total attempted marks separately from offered marks", () => {
    expect(mockInput.safeParse(demoMock).success).toBe(true);
    expect(mockInput.safeParse({ ...demoMock, marks: 80 }).success).toBe(false);
    expect(mockInput.safeParse({ ...demoMock, sections: [{ ...demoMock.sections[0], attempt: 5 }] }).success).toBe(false);
  });

  it("rejects repeated questions, unsupported topics, wrong question types and incomplete sections", () => {
    const [section] = demoMock.sections;
    const topics = new Set(demoTopics.filter(topic => topic.status !== "removed").map(topic => topic.id));
    const existing = new Set<string>();
    expect(validateSection(section, section.questions, topics, existing)).toBe(true);
    expect(validateSection(section, section.questions.slice(1), topics, existing)).toBe(false);
    for (const patch of [{ topicId: "batch-systems" }, { type: "Definition" }, { text: section.questions[0].text.toUpperCase() }]) {
      const changed = [section.questions[0], { ...section.questions[1], ...patch }, ...section.questions.slice(2)];
      expect(validateSection(section, changed, topics, existing)).toBe(false);
    }
    existing.add(normalize(section.questions[0].text));
    expect(validateSection(section, section.questions, topics, existing)).toBe(false);
  });

  it("allocates the exact daily budget and reaches every active topic in a seven-day plan", () => {
    const tasks = allocatePlan(demoAnalysis.ranking, { days: 7, minutes: 91 });
    for (let day = 1; day <= 7; day++) {
      expect(tasks.filter(task => task.day === day).reduce((sum, task) => sum + task.minutes, 0)).toBe(91);
    }
    expect(new Set(tasks.filter(task => task.kind === "Study").map(task => task.title)).size).toBe(9);
    expect(tasks).toEqual(expect.arrayContaining([
      expect.objectContaining({ day: 6, kind: "Mock" }), expect.objectContaining({ day: 7, kind: "Review" }),
    ]));
  });
});

describe("historical mock structure inference", () => {
  function specimen(id: string, year?: number, session = "December"): Paper {
    return { ...paper(id, year, [
      { text: `Define the memory operation in case ${id}`, marks: 5, section: "Section A" },
      { text: `Explain the interrupts in case ${id}`, marks: 5, section: "Section A" },
      { text: `Analyse the first kernel design in case ${id}`, type: "Long answer", section: "Section B", optionalGroup: "B:choose-two", required: 2 },
      { text: `Analyse the second kernel design in case ${id}`, type: "Long answer", section: "Section B", optionalGroup: "B:choose-two", required: 2 },
      { text: `Analyse the last kernel design in case ${id}`, type: "Long answer", section: "Section B", optionalGroup: "B:choose-two", required: 2 },
    ], 30, session), duration: 90 };
  }

  it("suggests the repeatable format and verifies attempted marks instead of offered marks", () => {
    const older = specimen("2022-A", 2022);
    const recent = specimen("2024-B", 2024);
    const suggestion = inferMockStructure([older, recent]);
    expect(suggestion).toEqual({
      marks: 30, duration: 90, support: 2, sections: [
        { title: "Section A", type: "Short answer", marks: 5, offered: 2, attempt: 2 },
        { title: "Section B", type: "Long answer", marks: 10, offered: 3, attempt: 2 },
      ],
    });
    expect(mockInput.safeParse({ ...suggestion, difficulty: "intermediate" }).success).toBe(true);
  });

  it("counts no more than one vote per session and does not count duplicate or undated papers", () => {
    const first = specimen("A", 2024);
    const sameSession = specimen("B", 2024, "december ");
    const elsewhere = specimen("C", 2024, "May");
    const undated = specimen("D");
    const copy = { ...first, id: "E", year: 2025 };
    expect(inferMockStructure([first, sameSession, undated, copy])).toBeNull();
    expect(inferMockStructure([first, sameSession, elsewhere, undated, copy])?.support).toBe(2);
    expect(inferMockStructure([first, specimen("F", 2024, "")])).toBeNull();
  });

  it("rejects incomplete, mixed, or unverified choice rules and header totals", () => {
    const first = specimen("2022-A", 2022);
    const second = specimen("2024-B", 2024);
    const changeQuestion = (patch: Partial<Question>) => ({
      ...second, questions: [...second.questions.slice(0, -1), { ...second.questions.at(-1)!, ...patch }],
    });
    for (const invalid of [
      changeQuestion({ required: null }), changeQuestion({ optionalGroup: null }),
      changeQuestion({ optionalGroup: "B:other-choice" }), changeQuestion({ type: "Definition" }),
      changeQuestion({ marks: null }), changeQuestion({ status: "review" }),
      changeQuestion({ parentNumber: "2" }), changeQuestion({ section: null }),
      { ...second, marks: 40 }, { ...second, duration: undefined },
    ]) {
      expect(inferMockStructure([first, invalid])).toBeNull();
    }
  });

  it("requires consistent variants and a majority across dated sessions", () => {
    const first = specimen("2022-A", 2022);
    const second = specimen("2023-A", 2023);
    const alternate = { ...specimen("2023-B", 2023), duration: 120 };
    expect(inferMockStructure([first, second, alternate])).toBeNull();
    const third = specimen("2024-A", 2024);
    expect(inferMockStructure([first, second, alternate, third])?.support).toBe(2);
    const fourth = { ...specimen("2025-A", 2025), duration: 120 };
    const fifth = { ...specimen("2026-A", 2026), duration: 120 };
    expect(inferMockStructure([first, second, fourth, fifth])).toBeNull();
  });
});

describe("structured question validation", () => {
  it("accepts unknown marks but rejects malformed source fields and unsupported question types", () => {
    const input = { ...demoPapers[0].questions[0], uncertain: true, marks: null };
    expect(extractedSchema.safeParse(input).success).toBe(true);
    expect(extractedSchema.safeParse({ ...input, marks: "5" }).success).toBe(false);
    expect(extractedSchema.safeParse({ ...input, number: 1 }).success).toBe(false);
    expect(extractedSchema.safeParse({ ...input, original: "  " }).success).toBe(false);
    expect(extractedSchema.safeParse({ ...input, type: "Unknown" }).success).toBe(false);
  });
});
