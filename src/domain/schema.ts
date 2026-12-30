import { z } from "zod";

export const types = ["Multiple choice", "Very short answer", "Short answer", "Long answer", "Numerical problem", "Programming question", "Diagram-based question", "Case study", "Definition", "Comparison", "Explanation", "Other"] as const;
export const kinds = ["Historical paper", "Internal assessment", "Current syllabus", "Historical syllabus", "Exam pattern", "Sample paper"] as const;
export const preparation = ["Not started", "Studying", "Practised", "Confident", "Needs revision"] as const;
const name = z.string().trim().min(1).max(140);
const optionalText = z.string().trim().max(140).optional();
export const yearSchema = z.coerce.number().int().min(1900).max(2100);
export const workspaceInput = z.object({
  name, subject: name, institution: optionalText, programme: optionalText,
  semester: optionalText, code: optionalText, examType: name.default("University exam"),
  date: z.iso.date().optional(), minutes: z.coerce.number().int().min(15).max(720).optional(),
  marks: z.coerce.number().int().min(1).max(300).optional(),
  duration: z.coerce.number().int().min(15).max(480).optional(),
});
export const metadata = z.object({
  year: yearSchema.optional(), session: optionalText, marks: z.coerce.number().positive().max(500).optional(),
  duration: z.coerce.number().int().min(1).max(720).optional(), variant: optionalText, source: optionalText,
  subject: optionalText, institution: optionalText, examType: optionalText,
});
export const topicSchema = z.object({
  title: name, unit: name, chapter: optionalText.nullable().transform(value => value ?? undefined).optional(),
  subtopics: z.array(name).max(12).nullable().transform(value => value ?? undefined).optional(),
  objectives: z.array(name).max(12).nullable().transform(value => value ?? undefined).optional(),
  weight: z.number().min(0).max(100).nullable(),
  status: z.enum(["current", "new", "removed"]).default("current"),
});
export const extractedSchema = z.object({
  number: z.string().max(32).nullable(), parentNumber: z.string().max(32).nullish(),
  original: z.string().trim().min(4).max(5000), text: z.string().trim().min(4).max(5000),
  marks: z.number().positive().max(500).nullable(), section: z.string().max(100).nullable(),
  type: z.enum(types), optionalGroup: z.string().max(60).nullable(),
  required: z.number().int().min(1).max(30).nullable(),
  difficulty: z.enum(["foundational", "intermediate", "advanced"]),
  concept: name, uncertain: z.boolean(),
});
export const questionUpdate = z.object({
  text: z.string().trim().min(4).max(5000), marks: z.number().positive().max(500).nullable(),
  type: z.enum(types), topicIds: z.array(z.string().max(64)).max(12),
  status: z.enum(["approved", "excluded", "review"]),
});
export const mockInput = z.object({
  marks: z.number().int().min(1).max(300), duration: z.number().int().min(15).max(480),
  difficulty: z.enum(["foundational", "intermediate", "advanced"]),
  sections: z.array(z.object({
    title: name, type: z.enum(types), offered: z.number().int().min(1).max(15),
    attempt: z.number().int().min(1).max(15), marks: z.number().int().min(1).max(100),
  }).refine(s => s.attempt <= s.offered, "Attempt count cannot exceed questions offered.")).min(1).max(6),
  units: z.array(name).max(60).optional(),
}).refine(x => x.sections.reduce((sum, s) => sum + s.attempt * s.marks, 0) === x.marks, "Attempted section marks must equal the configured exam total.");
export const planInput = z.object({ days: z.number().int().min(1).max(60), minutes: z.number().int().min(15).max(480) });
export type WorkspaceInput = z.infer<typeof workspaceInput>;
export type Metadata = z.infer<typeof metadata>;
export type DocKind = typeof kinds[number];
export type Topic = z.infer<typeof topicSchema> & { id: string };
export type MockInput = z.infer<typeof mockInput>;
export type PlanInput = z.infer<typeof planInput>;
export type Question = Omit<z.infer<typeof extractedSchema>, "uncertain"> & {
  id: string; page: number; documentId: string; topicIds: string[]; groupId?: string; status: "approved" | "excluded" | "review";
};
export type Paper = Metadata & { id: string; title: string; questions: Question[] };
