import { z } from "zod";

const integer = (fallback: number, min: number, max: number) => z.coerce.number().int().min(min).max(max).default(fallback);
const schema = z.object({
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\//).default("mongodb://127.0.0.1:27017"),
  MONGODB_DB: z.string().regex(/^[a-zA-Z0-9_-]{1,60}$/).default("examlens"),
  APP_URL: z.url().default("http://localhost:3000"),
  AUTH_SECRET: z.string().min(32).optional(),
  ADAPTION_API_KEY: z.string().optional(),
  ADAPTION_BASE_URL: z.literal("https://api.prod.adaptionlabs.ai").default("https://api.prod.adaptionlabs.ai"),
  ADAPTION_MODEL: z.string().regex(/^[\w.-]{1,80}$/).default("gemma-4-31b-it"),
  MAX_UPLOAD_MB: integer(16, 1, 32), MAX_DOCUMENT_PAGES: integer(35, 1, 80),
  WORKER_CONCURRENCY: integer(2, 1, 8), AI_TIMEOUT_MS: integer(60000, 1000, 180000),
  AI_RETRIES: integer(2, 0, 4), AI_CONCURRENCY: integer(2, 1, 8),
  AI_JOB_REQUESTS: integer(100, 1, 500), AI_DAILY_REQUESTS: integer(180, 1, 2000),
  AI_PROJECT_DAILY_REQUESTS: integer(400, 1, 10000),
  AI_CONTEXT_CHARS: integer(60000, 10000, 240000), AI_CACHE_HOURS: integer(168, 1, 720),
  GOOGLE_CLIENT_ID: z.string().optional(), GOOGLE_CLIENT_SECRET: z.string().optional(),
});

export class AppError extends Error {
  constructor(message: string, public status = 400, public retryable = false) { super(message); }
}

export function config() {
  const parsed = schema.safeParse({ ...process.env, AUTH_SECRET: process.env.AUTH_SECRET || undefined });
  if (!parsed.success) throw new AppError(`Invalid server configuration (${parsed.error.issues.map(i => i.path.join(".")).join(", ")}).`, 503);
  return parsed.data;
}
