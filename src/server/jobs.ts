import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { mockInput, planInput } from "@/domain/schema";
import { academicJob } from "./academic";
import { adaption, digest, type AcademicProvider } from "./adaption";
import { AppError, config } from "./config";
import { Job, initIndexes } from "./db";
import type { Scope } from "./resources";

const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
export const jobInput = z.discriminatedUnion("type", [
  z.object({ type: z.literal("process"), documentId: objectId.optional() }),
  z.object({ type: z.literal("analysis") }),
  z.object({ type: z.literal("backtest"), k: z.number().int().min(1).max(30).default(5) }),
  z.object({ type: z.literal("mock"), options: mockInput }),
  z.object({ type: z.literal("plan"), options: planInput }),
  z.object({ type: z.literal("deleteDocument"), documentId: objectId }),
  z.object({ type: z.literal("deleteWorkspace") }),
]);
export type JobInput = z.infer<typeof jobInput>;
const leaseMs = 60000;

export async function enqueue(scope: Scope, input: JobInput) {
  const key = digest(JSON.stringify(input));
  try {
    return await Job.create({ ...scope, type: input.type, params: input, key });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    const active = await Job.findOne({ ...scope, active: true });
    if (active?.key === key) return active;
    throw new AppError("A workspace job is already running. Wait for it to finish or cancel it first.", 409);
  }
}

export async function claim(worker: string, date = new Date()) {
  await Job.updateMany({ active: true, cancel: true, $or: [{ status: "queued" }, { status: "running", expires: { $lte: date } }] }, {
    $set: { status: "cancelled", active: false, stage: "Cancelled", finishedAt: date },
  });
  await Job.updateMany({
    active: true, status: "running", expires: { $lte: date }, $expr: { $gte: ["$attempts", "$maxAttempts"] },
  }, { $set: { status: "failed", active: false, stage: "Failed", error: "Processing was interrupted too many times. Retry the operation.", finishedAt: date } });
  return Job.findOneAndUpdate({
    active: true, cancel: false, $expr: { $lt: ["$attempts", "$maxAttempts"] },
    $or: [{ status: "queued", runAt: { $lte: date } }, { status: "running", expires: { $lte: date } }],
  }, {
    $set: { status: "running", stage: "Starting", claimedBy: worker, expires: new Date(date.valueOf() + leaseMs), heartbeat: date },
    $inc: { attempts: 1 },
  }, { sort: { runAt: 1, _id: 1 }, returnDocument: "after" }).lean();
}

export type ProviderFactory = (scope: Scope, signal: AbortSignal, reserve: () => Promise<void>) => AcademicProvider;
type Claim = NonNullable<Awaited<ReturnType<typeof claim>>>;

export async function execute(job: Claim, stopping: AbortSignal, factory: ProviderFactory = adaption) {
  const lease = { _id: job._id, claimedBy: job.claimedBy, attempts: job.attempts, status: "running" as const };
  const cancellation = new AbortController();
  const signal = AbortSignal.any([cancellation.signal, stopping]);
  const scope = { workspaceId: job.workspaceId.toString(), userId: job.userId };
  const start = Date.now();
  const heartbeat = async () => {
    const now = new Date();
    const response = await Job.updateOne({ ...lease, expires: { $gt: now }, cancel: false }, { $set: { heartbeat: now, expires: new Date(now.valueOf() + leaseMs) } });
    if (!response.matchedCount) cancellation.abort(new Error("Job lease ended or cancellation requested"));
  };
  const timer = setInterval(() => { heartbeat().catch(error => cancellation.abort(error)); }, 4000);
  const stage = async (stage: string, progress: number) => {
    await heartbeat();
    signal.throwIfAborted();
    await Job.updateOne(lease, { $set: { stage }, $max: { progress } });
  };
  const reserve = async () => {
    signal.throwIfAborted();
    const response = await Job.updateOne({ ...lease, cancel: false, aiRequests: { $lt: config().AI_JOB_REQUESTS } }, { $inc: { aiRequests: 1 } });
    if (!response.modifiedCount) throw new AppError("The configured AI request budget for this job has been reached.", 429);
  };
  try {
    const result = await academicJob(scope, job._id.toString(), job.type, job.params ?? {}, factory(scope, signal, reserve), stage, signal);
    signal.throwIfAborted();
    await Job.updateOne({ ...lease, cancel: false }, { $set: { status: "succeeded", active: false, stage: result, progress: 100, finishedAt: new Date(), error: "" } });
    console.info(JSON.stringify({ event: "job.succeeded", id: job._id, type: job.type, ms: Date.now() - start }));
  } catch (error) {
    const current = await Job.findOne(lease).lean();
    if (!current) return;
    const known = error instanceof AppError;
    const transient = error instanceof Error && error.name.startsWith("Mongo");
    const retry = !current.cancel && current.attempts < current.maxAttempts && (stopping.aborted || cancellation.signal.aborted || transient || (known && error.retryable));
    const status = current.cancel ? "cancelled" : retry ? "queued" : "failed";
    await Job.updateOne(lease, { $set: {
      status, active: retry, stage: retry ? "Waiting to retry" : current.cancel ? "Cancelled" : "Failed",
      error: current.cancel ? "" : known ? error.message : "Processing was interrupted. Retry this operation.",
      runAt: new Date(Date.now() + 1000 * 2 ** current.attempts + Math.random() * 1000),
      finishedAt: retry ? null : new Date(),
    }, $unset: { expires: 1, claimedBy: 1 } });
    console.info(JSON.stringify({ event: "job." + status, id: job._id, type: job.type, ms: Date.now() - start, attempt: job.attempts, code: known ? error.status : undefined }));
  } finally { clearInterval(timer); }
}

export async function runWorkers(signal: AbortSignal, provider?: ProviderFactory) {
  await initIndexes();
  const concurrency = config().WORKER_CONCURRENCY;
  console.info(JSON.stringify({ event: "worker.ready", concurrency }));
  await Promise.all(Array.from({ length: concurrency }, async () => {
    const worker = randomUUID();
    while (!signal.aborted) {
      try {
        const job = await claim(worker);
        if (job) await execute(job, signal, provider);
        else await sleep(750, undefined, { signal });
      } catch {
        if (signal.aborted) break;
        console.error(JSON.stringify({ event: "worker.connection_error" }));
        await sleep(2500, undefined, { signal }).catch(() => {});
      }
    }
  }));
}
