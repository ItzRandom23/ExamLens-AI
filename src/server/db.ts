import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";
import { GridFSBucket, MongoClient } from "mongodb";
import { config } from "./config";
import { kinds, preparation, types } from "@/domain/schema";

const globalDb = globalThis as typeof globalThis & { examlensConnection?: Promise<typeof mongoose>; examlensDriver?: MongoClient };
export function connect() {
  const { MONGODB_URI, MONGODB_DB } = config();
  return globalDb.examlensConnection ??= mongoose.connect(MONGODB_URI, {
    dbName: MONGODB_DB, maxPoolSize: 15, serverSelectionTimeoutMS: 4500,
  }).catch(error => { delete globalDb.examlensConnection; throw error; });
}

export function nativeDb() {
  const env = config();
  globalDb.examlensDriver ??= new MongoClient(env.MONGODB_URI, { maxPoolSize: 12, serverSelectionTimeoutMS: 4500 });
  return globalDb.examlensDriver.db(env.MONGODB_DB);
}

export function files() {
  return new GridFSBucket(nativeDb(), { bucketName: "examFiles" });
}

const oid = Schema.Types.ObjectId;
const scope = { userId: { type: String, required: true }, workspaceId: { type: oid, required: true } } as const;
const options = { strict: "throw", timestamps: true } as const;
const requiredText = { type: String, required: true, maxlength: 140 } as const;
const version = { type: Number, default: 1 } as const;
const mixed = Schema.Types.Mixed;
const docScope = { ...scope, documentId: { type: oid, required: true } } as const;

const workspace = new Schema({
  userId: scope.userId, name: requiredText, subject: requiredText, institution: String,
  programme: String, semester: String, code: String, examType: requiredText,
  date: String, minutes: Number, marks: Number, duration: Number,
  revision: { type: Number, default: 0 }, deleting: { type: Boolean, default: false }, schemaVersion: version,
}, options).index({ userId: 1, _id: -1 });

const document = new Schema({
  ...scope, kind: { type: String, enum: kinds, required: true }, filename: requiredText,
  hash: { type: String, required: true, match: /^[a-f0-9]{64}$/ }, mime: requiredText, bytes: Number,
  stage: { type: String, enum: ["Uploading", "Uploaded", "Extracting text", "Running OCR", "Analysing document structure", "Classifying questions", "Awaiting review", "Ready", "Failed"], default: "Uploading" },
  year: { type: Number, min: 1900, max: 2100 }, session: String, marks: { type: Number, min: 1 },
  duration: Number, variant: String, source: String, subject: String, institution: String, examType: String,
  error: String, pages: Number, deleting: { type: Boolean, default: false }, schemaVersion: version,
}, options).index({ workspaceId: 1, userId: 1, _id: -1 }).index({ workspaceId: 1, hash: 1 }, { unique: true })
  .index({ workspaceId: 1, kind: 1, year: 1, session: 1 });

const page = new Schema({ ...docScope, page: { type: Number, required: true, min: 1 }, text: { type: String, maxlength: 38000 }, ocr: Boolean }, options)
  .index({ workspaceId: 1, documentId: 1, page: 1 }, { unique: true });

const question = new Schema({
  ...docScope, key: requiredText, page: { type: Number, required: true, min: 1 }, number: String, parentNumber: String,
  original: { type: String, required: true, maxlength: 5000 }, text: { type: String, required: true, maxlength: 5000 },
  marks: { type: Number, min: 0, default: null }, section: String, type: { type: String, enum: types, required: true },
  optionalGroup: String, required: Number, difficulty: { type: String, enum: ["foundational", "intermediate", "advanced"] },
  concept: requiredText, status: { type: String, enum: ["approved", "excluded", "review"], required: true },
  topicIds: [String], manualMapping: Boolean, taxonomy: String, groupId: String,
}, options).index({ workspaceId: 1, userId: 1, _id: 1 }).index({ workspaceId: 1, documentId: 1, key: 1 }, { unique: true })
  .index({ workspaceId: 1, topicIds: 1 }).index({ workspaceId: 1, groupId: 1 });

const syllabus = new Schema({ ...docScope, topics: { type: [mixed], required: true }, version: requiredText, year: Number }, options)
  .index({ workspaceId: 1, version: 1 }, { unique: true }).index({ workspaceId: 1, documentId: 1 });

const paper = new Schema({ ...docScope, year: Number, session: String, fingerprint: String }, options)
  .index({ workspaceId: 1, documentId: 1 }, { unique: true }).index({ workspaceId: 1, year: 1, session: 1 });

const group = new Schema({ ...scope, key: requiredText, title: requiredText, topicId: String, exemplar: String }, options)
  .index({ workspaceId: 1, key: 1 }, { unique: true });

export const jobTypes = ["process", "analysis", "mock", "plan", "backtest", "deleteWorkspace", "deleteDocument"] as const;
const job = new Schema({
  ...scope, type: { type: String, enum: jobTypes, required: true }, params: mixed,
  status: { type: String, enum: ["queued", "running", "succeeded", "failed", "cancelled"], default: "queued" },
  active: { type: Boolean, default: true }, stage: { type: String, default: "Queued" }, progress: { type: Number, min: 0, max: 100, default: 0 },
  attempts: { type: Number, default: 0 }, maxAttempts: { type: Number, default: 3 },
  aiRequests: { type: Number, default: 0 },
  runAt: { type: Date, default: Date.now }, expires: Date, heartbeat: Date, claimedBy: String,
  cancel: { type: Boolean, default: false }, key: requiredText, error: String, finishedAt: Date,
}, options).index({ workspaceId: 1, active: 1 }, { unique: true, partialFilterExpression: { active: true } })
  .index({ status: 1, runAt: 1, expires: 1 }).index({ workspaceId: 1, userId: 1, _id: -1 });

const artifact = () => new Schema({ ...scope, jobId: { type: oid, required: true }, revision: Number,
  version: { type: String, required: true }, data: { type: mixed, required: true } }, options)
  .index({ workspaceId: 1, userId: 1, _id: -1 }).index({ jobId: 1 }, { unique: true });

const bookmark = new Schema({
  ...scope, questionId: { type: oid, required: true }, saved: Boolean,
  preparation: { type: String, enum: preparation, default: "Not started" },
}, options).index({ workspaceId: 1, questionId: 1 }, { unique: true });

const cache = new Schema({ ...scope, key: requiredText, response: mixed, expires: { type: Date, required: true } }, options)
  .index({ userId: 1, workspaceId: 1, key: 1 }, { unique: true }).index({ expires: 1 }, { expireAfterSeconds: 0 });

const usage = new Schema({
  userId: scope.userId, day: requiredText, model: requiredText, requests: { type: Number, default: 0 },
  input: { type: Number, default: 0 }, output: { type: Number, default: 0 }, cost: { type: Number, default: 0 }, cacheHits: { type: Number, default: 0 },
  expires: { type: Date, required: true },
}, options).index({ userId: 1, day: 1, model: 1 }, { unique: true }).index({ expires: 1 }, { expireAfterSeconds: 0 });

function model<S extends Schema>(name: string, schema: S) {
  return (mongoose.models[name] as Model<InferSchemaType<S>> | undefined) ?? mongoose.model<InferSchemaType<S>>(name, schema, name);
}
export const Workspace = model("workspaces", workspace);
export const Document = model("documents", document);
export const Page = model("documentPages", page);
export const QuestionModel = model("questions", question);
export const PaperModel = model("examinationPapers", paper);
export const Syllabus = model("syllabuses", syllabus);
export const Group = model("semanticGroups", group);
export const Job = model("analysisJobs", job);
export const AnalysisModel = model("analysisResults", artifact());
export const MockModel = model("mockExaminations", artifact());
export const PlanModel = model("revisionPlans", artifact());
export const BacktestModel = model("backtestRuns", artifact());
export const Bookmark = model("bookmarks", bookmark);
export const Cache = model("aiResponseCache", cache);
export const Usage = model("aiUsageRecords", usage);

export const derivedModels = [AnalysisModel, MockModel, PlanModel, BacktestModel];

export async function initIndexes() {
  await connect();
  await Promise.all(Object.values(mongoose.models).map(collection => collection.createIndexes()));
  const db = nativeDb();
  async function ensure(collectionName: string, keys: Record<string, 1>, options: { unique?: boolean; expireAfterSeconds?: number } = {}) {
    const collection = db.collection(collectionName);
    try {
      await collection.createIndex(keys, options);
    } catch (error) {
      if ((error as { code?: number }).code !== 85) throw error;
      // Better Auth can create an equivalent index under its own name before the worker starts.
      const indexes = await collection.listIndexes().toArray();
      const equivalent = indexes.some(index => JSON.stringify(index.key) === JSON.stringify(keys)
        && Boolean(index.unique) === Boolean(options.unique) && index.expireAfterSeconds === options.expireAfterSeconds
        && !index.sparse && !index.partialFilterExpression && !index.collation);
      if (!equivalent) throw new Error(`Incompatible MongoDB index for ${collectionName}.`, { cause: error });
    }
  }
  await Promise.all([
    ensure("users", { email: 1 }, { unique: true }),
    ensure("accounts", { providerId: 1, accountId: 1 }, { unique: true }),
    ensure("accounts", { userId: 1 }),
    ensure("sessions", { token: 1 }, { unique: true }),
    ensure("sessions", { userId: 1 }),
    ensure("sessions", { expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ensure("rateLimits", { expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ensure("mutationLimits", { expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}
