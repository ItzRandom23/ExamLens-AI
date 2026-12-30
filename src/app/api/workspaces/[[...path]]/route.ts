import { z } from "zod";
import { kinds, metadata, preparation, questionUpdate, workspaceInput, type Topic } from "@/domain/schema";
import { latestTopics } from "@/server/academic";
import { AppError, config } from "@/server/config";
import { AnalysisModel, BacktestModel, Bookmark, Document, Job, MockModel, Page, PaperModel, PlanModel, QuestionModel, Usage, Workspace } from "@/server/db";
import { body, boundary, boundedBody, privateJson, sessionUser } from "@/server/http";
import { enqueue, jobInput } from "@/server/jobs";
import { changed, fileBytes, id, ownedDocument, ownedWorkspace, upload } from "@/server/resources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path?: string[] }> };
const bookmarkInput = z.object({ saved: z.boolean(), preparation: z.enum(preparation) });

async function handle(request: Request, context: Context) {
  const userId = await sessionUser(request);
  const { path = [] } = await context.params;
  const [workspaceId, entity, entityId, action, item, ...tail] = path;
  const method = request.method;
  const query = new URL(request.url).searchParams;
  if (!workspaceId) {
    if (method === "POST") {
      if (await Workspace.countDocuments({ userId }) >= 30) throw new AppError("Your account has reached its 30-workspace limit.", 409);
      const workspace = await Workspace.create({ ...workspaceInput.parse(await body(request)), userId });
      return privateJson({ id: workspace.id }, 201);
    }
    if (method === "GET") {
      const cursor = query.get("cursor");
      const workspaces = await Workspace.find({ userId, deleting: false, ...(cursor && { _id: { $lt: id(cursor) } }) }).sort({ _id: -1 }).limit(21).lean();
      return privateJson({ workspaces: workspaces.slice(0, 20), cursor: workspaces.length > 20 ? workspaces[19]._id : null });
    }
    throw new AppError("Route not found.", 404);
  }
  const scope = { workspaceId, userId };
  const workspace = await ownedWorkspace(userId, workspaceId);
  if (tail.length) throw new AppError("Route not found.", 404);
  if (!entity) {
    if (method === "GET") {
      const [documents, jobs, analysis, analyses, mocks, plan, backtest, bookmarks, usage, syllabus] = await Promise.all([
        Document.find({ ...scope, deleting: false }).sort({ _id: -1 }).limit(30).lean(),
        Job.find(scope).sort({ _id: -1 }).limit(12).lean(),
        AnalysisModel.findOne(scope).sort({ _id: -1 }).lean(),
        AnalysisModel.find(scope).select("createdAt revision").sort({ _id: -1 }).limit(10).lean(),
        MockModel.find(scope).sort({ _id: -1 }).limit(20).lean(),
        PlanModel.findOne(scope).sort({ _id: -1 }).lean(),
        BacktestModel.findOne(scope).sort({ _id: -1 }).lean(),
        Bookmark.find(scope).limit(4200).lean(),
        Usage.find({ userId }).sort({ day: -1 }).limit(15).lean(),
        latestTopics(scope),
      ]);
      return privateJson({ workspace, documents, jobs, analyses: analyses.map(a => ({ _id: a._id, createdAt: a.createdAt, revision: a.revision })),
        analysis, mocks, plan, backtest, bookmarks, usage,
        topics: syllabus?.topics ?? (analysis?.data?.topics as Topic[] | undefined) ?? [], adaptionReady: Boolean(config().ADAPTION_API_KEY) });
    }
    if (method === "PATCH") {
      const fields = workspaceInput.partial().parse(await body(request));
      await Workspace.updateOne({ _id: workspaceId, userId, deleting: false }, { $set: fields }, { runValidators: true });
      return privateJson({ ok: true });
    }
    if (method === "DELETE") return privateJson({ id: (await enqueue(scope, { type: "deleteWorkspace" })).id }, 202);
  }
  if (entity === "jobs") {
    if (!entityId && method === "POST") {
      const input = jobInput.parse(await body(request));
      if (input.type === "deleteDocument" || input.type === "deleteWorkspace") throw new AppError("Use the resource deletion endpoint.", 405);
      if (input.type === "process" && input.documentId) await ownedDocument(scope, input.documentId);
      return privateJson({ id: (await enqueue(scope, input)).id }, 202);
    }
    if (entityId && !action && method === "DELETE") {
      const task = await Job.updateOne({ ...scope, _id: id(entityId), active: true, type: { $nin: ["deleteWorkspace", "deleteDocument"] } }, { $set: { cancel: true } });
      if (!task.matchedCount) throw new AppError("No cancellable job was found.", 404);
      return privateJson({ ok: true }, 202);
    }
  }
  if (entity === "documents") {
    if (!entityId && method === "POST") {
      const type = request.headers.get("content-type");
      if (!type?.startsWith("multipart/form-data;")) throw new AppError("Upload using multipart form data.", 415);
      const bytes = await boundedBody(request, config().MAX_UPLOAD_MB * 1024 * 1024 + 65536);
      let form: FormData;
      try { form = await new Response(new Uint8Array(bytes), { headers: { "Content-Type": type } }).formData(); }
      catch { throw new AppError("The multipart upload is invalid.", 400); }
      const file = form.get("file");
      if (!(file instanceof File)) throw new AppError("Select a file to upload.", 400);
      const kind = z.enum(kinds).parse(form.get("kind"));
      const fields = metadata.parse(Object.fromEntries([...form.entries()].filter(([, value]) => typeof value === "string" && value.trim())));
      return privateJson(await upload(scope, Buffer.from(await file.arrayBuffer()), file.name, kind, fields), 201);
    }
    if (entityId) {
      const document = await ownedDocument(scope, entityId);
      if (!action && method === "PATCH") {
        const fields = metadata.parse(await body(request));
        await Document.updateOne({ ...scope, _id: document._id }, { $set: fields }, { runValidators: true });
        await PaperModel.updateOne({ ...scope, documentId: document._id }, { $set: { year: fields.year, session: fields.session } });
        await changed(scope);
        return privateJson({ ok: true });
      }
      if (!action && method === "DELETE") return privateJson({ id: (await enqueue(scope, { type: "deleteDocument", documentId: entityId })).id }, 202);
      if (action === "file" && !item && method === "GET") return new Response(new Uint8Array(await fileBytes(scope, entityId)), {
        headers: { "Content-Type": document.mime, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(document.filename)}`,
          "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
      });
      if (action === "pages" && item && method === "GET") {
        const page = z.coerce.number().int().min(1).max(100).parse(item);
        const result = await Page.findOne({ ...scope, documentId: document._id, page }).select("page text ocr").lean();
        if (!result) throw new AppError("Source page not found.", 404);
        return privateJson(result);
      }
    }
  }
  if (entity === "questions") {
    if (!entityId && method === "GET") {
      const cursor = query.get("cursor"), documentId = query.get("documentId");
      const questions = await QuestionModel.find({ ...scope, ...(cursor && { _id: { $gt: id(cursor) } }), ...(documentId && { documentId: id(documentId) }) })
        .sort({ _id: 1 }).limit(81).lean();
      return privateJson({ questions: questions.slice(0, 80), cursor: questions.length > 80 ? questions[79]._id : null });
    }
    if (entityId) {
      const question = await QuestionModel.findOne({ ...scope, _id: id(entityId) }).lean();
      if (!question) throw new AppError("Question not found.", 404);
      if (!action && method === "PATCH") {
        const values = questionUpdate.parse(await body(request));
        if (values.topicIds.length) {
          const taxonomy = (await latestTopics(scope))?.topics ?? (await AnalysisModel.findOne(scope).sort({ _id: -1 }).lean())?.data?.topics ?? [];
          const allowed = new Set((taxonomy as Topic[]).map(t => t.id));
          if (values.topicIds.some(t => !allowed.has(t))) throw new AppError("Select topics from this workspace's active syllabus.", 422);
        }
        const manualMapping = Boolean(question.manualMapping || [...values.topicIds].sort().join() !== [...question.topicIds].sort().join());
        await QuestionModel.updateOne({ ...scope, _id: question._id }, { $set: {
          ...values, manualMapping, ...(values.text !== question.text && !manualMapping ? { taxonomy: "" } : {}),
        } }, { runValidators: true });
        const remaining = await QuestionModel.exists({ ...scope, documentId: question.documentId, status: "review" });
        if (!remaining) await Document.updateOne({ ...scope, _id: question.documentId, stage: "Awaiting review", year: { $exists: true }, error: "" }, { $set: { stage: "Ready" } });
        await changed(scope);
        return privateJson({ ok: true });
      }
      if (action === "bookmark" && method === "POST") {
        const values = bookmarkInput.parse(await body(request));
        await Bookmark.updateOne({ ...scope, questionId: question._id }, { $set: values }, { upsert: true, runValidators: true });
        return privateJson({ ok: true });
      }
    }
  }
  if (entity === "plan" && entityId && !action && method === "PATCH") {
    const { taskId, done } = z.object({ taskId: z.string().regex(/^\d+-(?:\d+|practice)$/), done: z.boolean() }).parse(await body(request));
    const result = await PlanModel.updateOne({ ...scope, _id: id(entityId), "data.tasks.id": taskId }, { $set: { "data.tasks.$[task].done": done } }, { arrayFilters: [{ "task.id": taskId }] });
    if (!result.matchedCount) throw new AppError("Revision task not found.", 404);
    return privateJson({ ok: true });
  }
  if (entity === "analyses" && entityId && !action && method === "GET") {
    const analysis = await AnalysisModel.findOne({ ...scope, _id: id(entityId) }).lean();
    if (!analysis) throw new AppError("Analysis not found.", 404);
    return privateJson({ analysis });
  }
  throw new AppError("Route not found.", 404);
}

const route = (request: Request, context: Context) => boundary(() => handle(request, context));
export { route as GET, route as POST, route as PATCH, route as DELETE };
