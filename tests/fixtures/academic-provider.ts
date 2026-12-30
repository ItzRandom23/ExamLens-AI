import type { z } from "zod";
import type { AcademicProvider } from "../../src/server/adaption";
import type { MockInput } from "../../src/domain/schema";

const topics = [
  { title: "Memory", unit: "Memory management", weight: null, status: "current" },
  { title: "Scheduling", unit: "Process management", weight: null, status: "current" },
];

export const testProvider: AcademicProvider = {
  source: "Test fixture", model: "deterministic-test-fixture",
  async json<T>(task: string, _instructions: string, input: unknown, schema: z.ZodType<T>) {
    if (task === "syllabus") return schema.parse({ topics });
    if (task === "exam-pattern") return schema.parse({ guidance: "Practise structured explanations with a worked example." });
    if (task === "metadata") {
      return schema.parse({ year: null, session: null, marks: null, duration: null, subject: null, institution: null, examType: null, variant: null });
    }
    if (task === "questions") {
      const { content } = input as { content: string };
      const lines = content.split("\n").map(line => line.trim()).filter(line => /^(\d)\. /.test(line));
      return schema.parse({ questions: lines.map(line => {
        const [number, question] = [line[0], line.slice(3)];
        const concept = number === "1" ? "Memory" : "Scheduling";
        return { number, original: question, text: question.replace(/ \(5 marks\)$/, ""), marks: 5,
          section: "A", type: "Explanation", optionalGroup: null, required: null, difficulty: "intermediate", concept,
          uncertain: /draft/i.test(question) };
      }) });
    }
    if (task === "concept-classification" || task === "isolated-historical-mapping") {
      const { taxonomy, questions } = input as { taxonomy: { id: string; title: string }[]; questions: { id: string; concept: string }[] };
      return schema.parse({ items: questions.map(q => ({
        id: q.id, topics: taxonomy.filter(t => t.title === q.concept).map(t => t.id), equivalentGroup: null, concept: q.concept, uncertain: false,
      })) });
    }
    if (task === "mock-section") {
      const { section, topics } = input as { section: MockInput["sections"][number]; topics: { id: string; title: string }[] };
      return schema.parse({ questions: Array.from({ length: section.offered }, (_, index) => ({
        type: section.type, topicId: topics[index % topics.length].id, text: `For scenario ${String.fromCharCode(65 + index)}, illustrate ${topics[index % topics.length].title.toLowerCase()} with an example.`,
      })) });
    }
    if (task === "revision-plan" || task === "explanation") {
      const entries = (Array.isArray(input) ? input : (input as { tasks: unknown[] }).tasks) as { id: string }[];
      return schema.parse({ items: entries.map(t => ({ id: t.id, guidance: "Practise explaining each step with a worked example." })) });
    }
    throw new Error("Unknown test fixture task");
  },
};
