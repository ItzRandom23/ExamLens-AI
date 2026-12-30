import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuth } from "./auth";
import { AppError, config } from "./config";
import { connect, nativeDb } from "./db";

export const privateJson = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});

export async function boundary(run: () => Promise<Response>) {
  try { return await run(); } catch (error) {
    if (error instanceof AppError) return privateJson({ error: error.message }, error.status);
    if (error instanceof z.ZodError) return privateJson({ error: error.issues[0]?.message ?? "Invalid input." }, 422);
    const requestId = crypto.randomUUID();
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error(JSON.stringify({ event: "api.error", requestId, name }));
    return privateJson({ error: name.startsWith("Mongo") ? "MongoDB is unavailable. Check the service and try again." : `Request failed. Reference ${requestId}.` }, 503);
  }
}

export async function sessionUser(request: Request) {
  const mutation = request.method !== "GET" && request.method !== "HEAD";
  if (mutation && request.headers.get("origin") !== new URL(config().APP_URL).origin) throw new AppError("The request origin is not allowed.", 403);
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) throw new AppError("Sign in to access your exam workspaces.", 401);
  await connect();
  if (mutation) {
    const minute = Math.floor(Date.now() / 60000);
    const record = await nativeDb().collection<{ _id: string; count: number; expiresAt: Date }>("mutationLimits").findOneAndUpdate(
      { _id: `${session.user.id}/${minute}` }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((minute + 2) * 60000) } },
      { upsert: true, returnDocument: "after" },
    );
    if ((record?.count ?? 0) > 55) throw new AppError("Too many workspace changes. Retry in a minute.", 429);
  }
  return session.user.id;
}

export async function boundedBody(request: Request, max: number) {
  if (Number(request.headers.get("content-length")) > max) throw new AppError("The request exceeds the allowed upload size.", 413);
  if (!request.body) throw new AppError("A request body is required.", 400);
  const reader = request.body.getReader();
  const result: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) { await reader.cancel(); throw new AppError("The request exceeds the allowed upload size.", 413); }
      result.push(value);
    }
    return Buffer.concat(result);
  } finally { reader.releaseLock(); }
}

export async function body(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AppError("Send a JSON request body.", 415);
  const raw = await boundedBody(request, 32768);
  try { return JSON.parse(raw.toString("utf8")) as unknown; } catch { throw new AppError("The JSON body is invalid.", 400); }
}
