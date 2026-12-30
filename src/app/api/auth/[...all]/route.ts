import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/server/auth";
import { boundary } from "@/server/http";

export const runtime = "nodejs";
export const GET = (request: Request) => boundary(() => toNextJsHandler(getAuth()).GET(request));
export const POST = (request: Request) => boundary(() => toNextJsHandler(getAuth()).POST(request));
