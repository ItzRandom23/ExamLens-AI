import { Types } from "mongoose";
import { ObjectId } from "mongodb";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { Bookmark, Cache, Document, files, Group, Job, nativeDb, Page, PaperModel, QuestionModel, Syllabus, Usage, Workspace, connect, derivedModels } from "./db";
import { AppError } from "./config";
import { digest } from "./adaption";
import { detectFile } from "./extraction";
import type { DocKind, Metadata } from "@/domain/schema";

export type Scope = { userId: string; workspaceId: string };
export const id = (input: string) => {
  if (!/^[0-9a-f]{24}$/i.test(input)) throw new AppError("Resource not found.", 404);
  return new Types.ObjectId(input);
};

export async function ownedWorkspace(userId: string, workspaceId: string) {
  const workspace = await Workspace.findOne({ _id: id(workspaceId), userId, deleting: false }).lean();
  if (!workspace) throw new AppError("Workspace not found.", 404);
  return workspace;
}

export async function ownedDocument(scope: Scope, documentId: string) {
  const doc = await Document.findOne({ ...scope, _id: id(documentId), deleting: false }).lean();
  if (!doc) throw new AppError("Document not found.", 404);
  return doc;
}

export async function changed(scope: Scope) {
  await Workspace.updateOne({ _id: scope.workspaceId, userId: scope.userId }, { $inc: { revision: 1 } });
}

async function deleteFile(fileId: string, scope: Scope) {
  const _id = new ObjectId(fileId);
  const stored = await nativeDb().collection("examFiles.files").findOne({ _id, "metadata.userId": scope.userId, "metadata.workspaceId": scope.workspaceId });
  if (stored) await files().delete(_id);
  else {
    const occupied = await nativeDb().collection("examFiles.files").findOne({ _id }, { projection: { _id: 1 } });
    if (!occupied) await nativeDb().collection("examFiles.chunks").deleteMany({ files_id: _id });
  }
}

export async function upload(scope: Scope, bytes: Buffer, rawName: string, kind: DocKind, metadata: Metadata) {
  const filename = rawName.replace(/[^\p{L}\p{N} ._()-]/gu, "_").trim().slice(-135) || "document";
  const mime = detectFile(bytes, filename);
  const hash = digest(bytes);
  if (await Document.countDocuments(scope) >= 30) throw new AppError("This workspace has reached its 30-document limit.", 409);
  let doc;
  try {
    doc = await Document.create({ ...scope, filename, hash, bytes: bytes.length, kind, mime, ...metadata });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new AppError("This exact document is already in the workspace.", 409);
    throw error;
  }
  const documentId = doc.id;
  try {
    await pipeline(Readable.from([bytes]), files().openUploadStreamWithId(new ObjectId(documentId), filename, { metadata: { ...scope, mime } }));
    await ownedWorkspace(scope.userId, scope.workspaceId);
    const updated = await Document.updateOne({ ...scope, _id: documentId, deleting: false, stage: "Uploading" }, { $set: { stage: "Uploaded" } });
    if (!updated.modifiedCount) throw new AppError("The document was removed while uploading.", 409);
    await changed(scope);
    return { id: documentId, filename };
  } catch (error) {
    await deleteFile(documentId, scope);
    await Document.deleteOne({ ...scope, _id: documentId });
    throw error;
  }
}

export async function fileBytes(scope: Scope, documentId: string) {
  const found = await nativeDb().collection("examFiles.files").findOne({ _id: new ObjectId(documentId), "metadata.userId": scope.userId, "metadata.workspaceId": scope.workspaceId });
  if (!found) throw new AppError("The original file is unavailable. Remove and re-upload the document.", 404);
  const buffers = [];
  for await (const chunk of files().openDownloadStream(new ObjectId(documentId))) buffers.push(chunk as Buffer);
  return Buffer.concat(buffers);
}

export async function deleteDocument(scope: Scope, documentId: string) {
  const _id = id(documentId);
  await Document.updateOne({ ...scope, _id }, { $set: { deleting: true } });
  const questions = await QuestionModel.find({ ...scope, documentId }).select("_id").lean();
  await deleteFile(documentId, scope);
  await Promise.all([
    Page.deleteMany({ ...scope, documentId }), QuestionModel.deleteMany({ ...scope, documentId }),
    PaperModel.deleteMany({ ...scope, documentId }), Syllabus.deleteMany({ ...scope, documentId }),
    Bookmark.deleteMany({ ...scope, questionId: { $in: questions.map(q => q._id) } }),
    Group.deleteMany(scope), Cache.deleteMany(scope),
    ...derivedModels.map(model => model.deleteMany(scope)),
  ]);
  await Document.deleteOne({ ...scope, _id });
  await changed(scope);
}

export async function deleteWorkspace(scope: Scope, preserveJob?: string) {
  await Workspace.updateOne({ _id: scope.workspaceId, userId: scope.userId }, { $set: { deleting: true } });
  const docs = await Document.find(scope).select("_id").lean();
  for (const doc of docs) await deleteFile(doc._id.toString(), scope);
  await Promise.all([
    Page.deleteMany(scope), QuestionModel.deleteMany(scope), PaperModel.deleteMany(scope), Syllabus.deleteMany(scope),
    Bookmark.deleteMany(scope), Group.deleteMany(scope), Cache.deleteMany(scope),
    Job.deleteMany({ ...scope, ...(preserveJob ? { _id: { $ne: id(preserveJob) } } : {}) }),
    ...derivedModels.map(model => model.deleteMany(scope)),
  ]);
  await Document.deleteMany(scope);
  await Workspace.deleteOne({ _id: scope.workspaceId, userId: scope.userId });
}

export async function deleteAccountResources(userId: string) {
  await connect();
  if (await Job.exists({ userId, active: true })) throw new AppError("Wait for active workspace processing before deleting your account.", 409);
  const owned = await Workspace.find({ userId }).select("_id");
  for (const workspace of owned) await deleteWorkspace({ userId, workspaceId: workspace.id });
  await Promise.all([Usage.deleteMany({ userId }), Job.deleteMany({ userId })]);
}
