import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  AnalysisModel, BacktestModel, Bookmark, Cache, Document, Group, Job, MockModel, Page,
  PaperModel, PlanModel, QuestionModel, Syllabus, Usage, Workspace, initIndexes, nativeDb,
} from "../src/server/db";
import { claim, enqueue, execute, type ProviderFactory } from "../src/server/jobs";
import { deleteAccountResources, deleteDocument, fileBytes, ownedDocument, ownedWorkspace, upload, type Scope } from "../src/server/resources";
import { textPdf } from "./fixtures/pdf";

let mongo: MongoMemoryServer | undefined;
let driver: ReturnType<typeof nativeDb>["client"] | undefined;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({
    binary: { version: process.env.MONGOMS_VERSION ?? "8.3.16" },
    instance: { dbName: "examlens_persistence_test" },
  });
  vi.stubEnv("MONGODB_URI", mongo.getUri());
  vi.stubEnv("MONGODB_DB", "examlens_persistence_test");
  driver = nativeDb().client;
  await initIndexes();
}, 180_000);

afterAll(async () => {
  await Promise.all([mongoose.disconnect(), driver?.close()]);
  await mongo?.stop();
  vi.unstubAllEnvs();
});

async function workspace(userId: string): Promise<Scope> {
  const record = await Workspace.create({ userId, name: "Example exam", subject: "Operating Systems", examType: "University exam" });
  return { userId, workspaceId: record.id };
}

async function sourceRecords(scope: Scope, documentId: string) {
  const filter = { ...scope, documentId };
  const text = "Explain how a page fault is handled.";
  const question = await QuestionModel.create({
    ...filter, key: "question-1", page: 1, original: text, text, marks: 5,
    type: "Explanation", concept: "Demand paging", status: "approved", topicIds: ["paging"], groupId: "demand-paging",
  });
  await Promise.all([
    Page.create({ ...filter, page: 1, text, ocr: false }),
    PaperModel.create({ ...filter, year: 2025, session: "December", fingerprint: "paper-fixture" }),
    Bookmark.create({ ...scope, questionId: question._id, saved: true }),
    Group.create({ ...scope, key: "demand-paging", title: "Demand paging", topicId: "paging" }),
    Cache.create({ ...scope, key: "classification-1", response: { topic: "paging" }, expires: new Date(Date.now() + 3600000) }),
  ]);
  return question.id;
}

async function derivedRecords(scope: Scope) {
  await Promise.all([AnalysisModel, MockModel, PlanModel, BacktestModel].map(model => model.create({
    ...scope, jobId: new mongoose.Types.ObjectId(), revision: 1, version: "test", data: { marked: "fixture" },
  })));
}

function countWorkspaceRecords(collection: string, scope: Scope) {
  return nativeDb().collection(collection).countDocuments({ ...scope, workspaceId: new ObjectId(scope.workspaceId) });
}

describe("MongoDB indexes and schemas", () => {
  it("pings MongoDB and verifies unique compound, lease, and TTL indexes exist in the database", async () => {
    const db = nativeDb();
    expect(await db.command({ ping: 1 })).toMatchObject({ ok: 1 });
    expect(await db.collection("documents").indexes()).toEqual(expect.arrayContaining([
      expect.objectContaining({ unique: true, key: { workspaceId: 1, hash: 1 } }),
    ]));
    expect(await db.collection("analysisJobs").indexes()).toEqual(expect.arrayContaining([
      expect.objectContaining({ unique: true, key: { workspaceId: 1, active: 1 }, partialFilterExpression: { active: true } }),
      expect.objectContaining({ key: { status: 1, runAt: 1, expires: 1 } }),
    ]));
    for (const [name, field] of [["aiResponseCache", "expires"], ["sessions", "expiresAt"], ["mutationLimits", "expiresAt"]]) {
      expect(await db.collection(name).indexes()).toEqual(expect.arrayContaining([
        expect.objectContaining({ key: { [field]: 1 }, expireAfterSeconds: 0 }),
      ]));
    }
  });

  it("validates bounded fields, requires ownership and rejects undeclared properties", async () => {
    await expect(Workspace.create({ name: "Incomplete", subject: "Operating Systems", examType: "Final" })).rejects.toThrow("userId");
    expect(() => new Workspace({ userId: "schema-owner", danger: "unknown" })).toThrow("strict mode");
    const scope = await workspace("schema-owner");
    await expect(Document.create({
      ...scope, kind: "Historical paper", filename: "incorrect.pdf", mime: "application/pdf", hash: "invalid", year: 1750,
    })).rejects.toThrow("hash");
    await expect(Page.create({
      ...scope, documentId: new mongoose.Types.ObjectId(), page: 1, text: "a".repeat(38001),
    })).rejects.toThrow("text");
    await expect(Job.create({ ...scope, type: "process", key: "job", progress: 101 })).rejects.toThrow("progress");
  });
});

describe("GridFS and workspace ownership", () => {
  it("roundtrips a PDF, persists its metadata, and rejects cross-account and cross-workspace access", async () => {
    const own = await workspace("owner-one");
    const other = await workspace("owner-two");
    const ownSecond = await workspace(own.userId);
    const bytes = textPdf([["Synthetic Operating Systems Exam", "Q1. Explain the difference between paging and segmentation."]]);
    const uploaded = await upload(own, bytes, "Paper / December 2025.pdf", "Historical paper", { year: 2025, session: "December", marks: 100 });
    expect(uploaded.filename).toBe("Paper _ December 2025.pdf");
    expect(await fileBytes(own, uploaded.id)).toEqual(bytes);
    expect(await ownedDocument(own, uploaded.id)).toMatchObject({ year: 2025, bytes: bytes.length, stage: "Uploaded", session: "December" });
    expect(await ownedWorkspace(own.userId, own.workspaceId)).toMatchObject({ revision: 1 });
    await expect(ownedWorkspace(other.userId, own.workspaceId)).rejects.toMatchObject({ status: 404 });
    await expect(ownedDocument(other, uploaded.id)).rejects.toMatchObject({ status: 404 });
    await expect(fileBytes({ userId: other.userId, workspaceId: own.workspaceId }, uploaded.id)).rejects.toMatchObject({ status: 404 });
    await expect(fileBytes(ownSecond, uploaded.id)).rejects.toMatchObject({ status: 404 });
    await expect(upload(own, bytes, "copy.pdf", "Historical paper", {})).rejects.toMatchObject({ status: 409 });
    const independentUpload = await upload(ownSecond, bytes, "copy.pdf", "Historical paper", {});
    expect(independentUpload.id).not.toBe(uploaded.id);
    expect(await fileBytes(ownSecond, independentUpload.id)).toEqual(bytes);
  });

  it("removes a single document, its GridFS chunks and derived records while retaining the other source", async () => {
    const scope = await workspace("document-delete-owner");
    const paper = await upload(scope, Buffer.from("Explain how a page fault is handled."), "paper.txt", "Historical paper", { year: 2025 });
    const syllabus = await upload(scope, Buffer.from("Unit 1: Demand paging."), "syllabus.txt", "Current syllabus", {});
    await Syllabus.create({ ...scope, documentId: syllabus.id, version: "v1", topics: [{ id: "paging", title: "Demand paging" }] });
    const questionId = await sourceRecords(scope, paper.id);
    await derivedRecords(scope);
    const db = nativeDb(), fileId = new ObjectId(paper.id);
    expect(await db.collection("examFiles.chunks").countDocuments({ files_id: fileId })).toBeGreaterThan(0);

    await deleteDocument(scope, paper.id);

    await expect(ownedDocument(scope, paper.id)).rejects.toMatchObject({ status: 404 });
    await expect(fileBytes(scope, paper.id)).rejects.toMatchObject({ status: 404 });
    expect(await db.collection("examFiles.chunks").countDocuments({ files_id: fileId })).toBe(0);
    const deletedScope = { ...scope, documentId: paper.id };
    expect(await Page.countDocuments(deletedScope)).toBe(0);
    expect(await QuestionModel.countDocuments(deletedScope)).toBe(0);
    expect(await PaperModel.countDocuments(deletedScope)).toBe(0);
    expect(await Bookmark.countDocuments({ ...scope, questionId })).toBe(0);
    for (const model of [Group, Cache, AnalysisModel, MockModel, PlanModel, BacktestModel]) {
      expect(await countWorkspaceRecords(model.collection.name, scope)).toBe(0);
    }
    expect(await ownedDocument(scope, syllabus.id)).toMatchObject({ kind: "Current syllabus" });
    expect(await Syllabus.countDocuments({ ...scope, documentId: syllabus.id })).toBe(1);
  });
});

describe("durable analysis jobs", () => {
  it("coalesces duplicate enqueue requests and allows only one worker to claim a job", async () => {
    const scope = await workspace("concurrent-owner");
    const queued = await Promise.all(Array.from({ length: 6 }, () => enqueue(scope, { type: "analysis" })));
    expect(new Set(queued.map(job => job.id)).size).toBe(1);
    await expect(enqueue(scope, { type: "backtest", k: 5 })).rejects.toMatchObject({ status: 409 });

    const claims = await Promise.all(Array.from({ length: 6 }, (_, index) => claim(`worker-${index}`)));
    const claimed = claims.filter(result => result !== null);
    expect(claimed).toHaveLength(1);
    expect(claimed[0]).toMatchObject({ status: "running", attempts: 1, claimedBy: expect.stringMatching(/^worker-/), expires: expect.any(Date) });
    expect(claimed[0]!._id.toString()).toBe(queued[0].id);
    await Job.deleteOne({ ...scope, _id: queued[0].id });
  });

  it("recovers an expired lease, prevents a stale worker from succeeding, and bounds abandoned retries", async () => {
    const scope = await workspace("recovery-owner");
    const job = await enqueue(scope, { type: "analysis" });
    await Job.updateOne({ ...scope, _id: job.id }, { $set: { maxAttempts: 2 } });
    const time = Date.now() + 1000;
    const initial = await claim("offline-worker", new Date(time));
    expect(initial).toMatchObject({ status: "running", attempts: 1, claimedBy: "offline-worker" });
    expect(await claim("early-worker", new Date(time + 59000))).toBeNull();
    const recovered = await claim("replacement-worker", new Date(time + 60001));
    expect(recovered).toMatchObject({ _id: initial?._id, status: "running", attempts: 2, claimedBy: "replacement-worker" });

    const noInference: ProviderFactory = () => ({
      source: "Test fixture", model: "lease-fixture", async json() { throw new Error("A stale worker cannot call inference."); },
    });
    await execute(initial!, new AbortController().signal, noInference);
    expect(await Job.findById(job.id).lean()).toMatchObject({ status: "running", claimedBy: "replacement-worker", attempts: 2 });
    expect(await claim("last-worker", new Date(time + 120002))).toBeNull();
    expect(await Job.findById(job.id).lean()).toMatchObject({ status: "failed", active: false, attempts: 2, finishedAt: expect.any(Date) });
  });

  it("honors queued cancellation before assigning the job to a worker", async () => {
    const scope = await workspace("cancellation-owner");
    const job = await enqueue(scope, { type: "analysis" });
    await Job.updateOne({ ...scope, _id: job.id }, { $set: { cancel: true } });
    expect(await claim("idle-worker")).toBeNull();
    expect(await Job.findById(job.id).lean()).toMatchObject({ status: "cancelled", active: false, attempts: 0, finishedAt: expect.any(Date) });
  });

  it("executes a workspace deletion to completion while preserving unrelated owner data", async () => {
    const scope = await workspace("workspace-delete-owner");
    const other = await workspace("unrelated-owner");
    const bytes = Buffer.from("Explain how a page fault is handled.");
    const primary = await upload(scope, bytes, "paper.txt", "Historical paper", {});
    const independent = await upload(other, bytes, "other.txt", "Historical paper", {});
    await sourceRecords(scope, primary.id);
    await derivedRecords(scope);
    const deletion = await enqueue(scope, { type: "deleteWorkspace" });
    const job = await claim("deletion-worker");
    expect(job?._id.toString()).toBe(deletion.id);
    const noInference: ProviderFactory = () => ({
      source: "Test fixture", model: "deletion-fixture", async json() { throw new Error("Deleting a workspace cannot call inference."); },
    });

    await execute(job!, new AbortController().signal, noInference);

    expect(await Job.findById(deletion.id).lean()).toMatchObject({ status: "succeeded", stage: "Workspace deleted", active: false, progress: 100, finishedAt: expect.any(Date) });
    await expect(ownedWorkspace(scope.userId, scope.workspaceId)).rejects.toMatchObject({ status: 404 });
    expect(await nativeDb().collection("examFiles.files").countDocuments({ "metadata.workspaceId": scope.workspaceId })).toBe(0);
    expect(await nativeDb().collection("examFiles.chunks").countDocuments({ files_id: new ObjectId(primary.id) })).toBe(0);
    for (const model of [Document, Page, QuestionModel, PaperModel, Syllabus, Bookmark, Group, Cache, AnalysisModel, MockModel, PlanModel, BacktestModel]) {
      expect(await countWorkspaceRecords(model.collection.name, scope)).toBe(0);
    }
    expect(await ownedWorkspace(other.userId, other.workspaceId)).toMatchObject({ userId: other.userId });
    expect(await fileBytes(other, independent.id)).toEqual(bytes);
  });

  it("blocks account cleanup while work is active and then removes the owner's remaining data", async () => {
    const userId = "account-delete-owner";
    const first = await workspace(userId);
    const second = await workspace(userId);
    await upload(second, Buffer.from("Explain operating system memory management."), "paper.txt", "Historical paper", {});
    const job = await enqueue(first, { type: "analysis" });
    await Usage.create({ userId, day: "2026-12-29", model: "fixture", requests: 1, expires: new Date(Date.now() + 3600000) });
    await expect(deleteAccountResources(userId)).rejects.toMatchObject({ status: 409 });
    expect(await Workspace.countDocuments({ userId })).toBe(2);
    await Job.updateOne({ ...first, _id: job.id }, { $set: { active: false, status: "failed" } });
    await deleteAccountResources(userId);
    expect(await Workspace.countDocuments({ userId })).toBe(0);
    expect(await Job.countDocuments({ userId })).toBe(0);
    expect(await Usage.countDocuments({ userId })).toBe(0);
    expect(await nativeDb().collection("examFiles.files").countDocuments({ "metadata.userId": userId })).toBe(0);
  });
});
