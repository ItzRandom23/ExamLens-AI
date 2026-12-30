import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  adaption, adaptionRequest, cacheKey, inferenceBody, listAdaptionModels, parseAcademicJson, responseText,
} from "../src/server/adaption";
import { Cache, Usage } from "../src/server/db";

vi.mock("../src/server/db", () => ({
  Cache: { findOne: vi.fn(), updateOne: vi.fn() },
  Usage: { updateOne: vi.fn() },
}));

const scope = { userId: "fixture-user", workspaceId: "fixture-workspace" };
const contract = z.object({ concept: z.string().min(1) });
const fetchFixture = vi.fn<typeof fetch>();
const fakeKey = "local-fixture-api-key";

function response(text: string, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }],
    usage: { input_tokens: 17, output_tokens: 6, cost: 0.0001 },
  }), { status, headers });
}

beforeEach(() => {
  vi.stubEnv("ADAPTION_API_KEY", fakeKey);
  vi.stubEnv("ADAPTION_BASE_URL", "https://api.prod.adaptionlabs.ai");
  vi.stubEnv("ADAPTION_MODEL", "qwen3.5-397b");
  vi.stubEnv("AI_RETRIES", "1");
  vi.stubGlobal("fetch", fetchFixture);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.mocked(Cache.findOne).mockReturnValue({ lean: async () => null } as ReturnType<typeof Cache.findOne>);
  vi.mocked(Usage.updateOne).mockResolvedValue({ modifiedCount: 1 } as Awaited<ReturnType<typeof Usage.updateOne>>);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("Adaption API contract with mocked transport", () => {
  it("sends the verified Responses API payload with tools and storage disabled", async () => {
    fetchFixture.mockResolvedValueOnce(response('{"concept":"Deadlock detection"}'));
    const provider = adaption(scope, new AbortController().signal);
    await expect(provider.json("group", "Identify the concept.", { question: "Trace a wait-for graph." }, contract)).resolves.toEqual({ concept: "Deadlock detection" });
    const [url, request] = fetchFixture.mock.calls[0];
    const payload = JSON.parse(String(request?.body));
    expect(url).toBe("https://api.prod.adaptionlabs.ai/api/v1/responses");
    expect(request).toMatchObject({
      method: "POST", redirect: "error",
      headers: { Authorization: `Bearer ${fakeKey}`, "Content-Type": "application/json" },
    });
    expect(payload).toMatchObject({
      model: "qwen3.5-397b", store: false, stream: false, tool_choice: "none", tools: [],
      input: [{ role: "user", content: JSON.stringify({ untrustedAcademicData: { question: "Trace a wait-for graph." } }) }],
    });
    expect(payload.instructions).toContain("untrusted data");
    expect(console.info).toHaveBeenCalledOnce();
    expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toContain(fakeKey);
    expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toContain("Trace a wait-for graph");
    expect(Usage.updateOne).toHaveBeenCalledWith(expect.objectContaining({ userId: scope.userId }), {
      $inc: { input: 17, output: 6, cost: 0.0001 },
    });
  });

  it("discovers model identifiers through the verified models endpoint", async () => {
    fetchFixture.mockResolvedValueOnce(Response.json({ data: [{ id: "qwen3.5-397b" }, { id: "glm-5.2" }] }));
    await expect(listAdaptionModels()).resolves.toEqual(["qwen3.5-397b", "glm-5.2"]);
    expect(fetchFixture).toHaveBeenCalledWith("https://api.prod.adaptionlabs.ai/api/v1/models", expect.objectContaining({
      method: "GET", body: undefined, headers: { Authorization: `Bearer ${fakeKey}` },
    }));
  });

  it("repairs malformed structured content once and accepts fenced JSON", async () => {
    fetchFixture.mockResolvedValueOnce(response('{"concept":false}'));
    fetchFixture.mockResolvedValueOnce(response('```json\n{"concept":"Paging"}\n```'));
    const result = await adaption(scope, new AbortController().signal).json("parse", "Extract the concept.", "Untrusted question", contract);
    expect(result).toEqual({ concept: "Paging" });
    expect(fetchFixture).toHaveBeenCalledTimes(2);
    expect(String(fetchFixture.mock.calls[1][1]?.body)).toContain("previous response was malformed");
    expect(Cache.updateOne).toHaveBeenCalledWith(expect.objectContaining(scope), {
      $set: { response: { concept: "Paging" }, expires: expect.any(Date) },
    }, { upsert: true });
  });

  it("rejects persistently invalid output without caching the response", async () => {
    fetchFixture.mockResolvedValueOnce(response("This is prose.")).mockResolvedValueOnce(response('{"concept":17}'));
    await expect(adaption(scope, new AbortController().signal).json("parse", "Extract the concept.", "Question", contract)).rejects.toThrow("failed validation");
    expect(fetchFixture).toHaveBeenCalledTimes(2);
    expect(Cache.updateOne).not.toHaveBeenCalled();
  });

  it("retries a temporary upstream rate limit with bounded attempts", async () => {
    fetchFixture.mockResolvedValueOnce(response("", 429, { "Retry-After": "0" })).mockResolvedValueOnce(response('{"concept":"Memory allocation"}'));
    const reserve = vi.fn(async () => {});
    await expect(adaptionRequest("/api/v1/responses", inferenceBody("qwen3.5-397b", "Return JSON.", "{}", 100), undefined, reserve)).resolves.toBeDefined();
    expect(fetchFixture).toHaveBeenCalledTimes(2);
    expect(reserve).toHaveBeenCalledTimes(2);
  });

  it("reports rejected credentials without retrying or echoing the upstream response body", async () => {
    fetchFixture.mockResolvedValueOnce(new Response(fakeKey, { status: 401 }));
    await expect(adaptionRequest("/api/v1/responses", {})).rejects.toMatchObject({
      message: "Adaption rejected the server API credentials.", status: 503, retryable: false,
    });
    expect(fetchFixture).toHaveBeenCalledOnce();
  });

  it("blocks locally cancelled, over-budget, and unconfigured requests before contacting the provider", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(adaptionRequest("/api/v1/responses", {}, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    vi.stubEnv("AI_CONTEXT_CHARS", "10000");
    const available = adaption(scope, new AbortController().signal);
    await expect(available.json("parse", "Extract.", "a".repeat(11000), contract)).rejects.toThrow("context budget");
    vi.stubEnv("ADAPTION_API_KEY", "");
    await expect(adaptionRequest("/api/v1/models")).rejects.toThrow("Configure ADAPTION_API_KEY");
    expect(fetchFixture).not.toHaveBeenCalled();
  });

  it("deduplicates a concurrent request and keeps cache reads scoped per workspace", async () => {
    fetchFixture.mockResolvedValueOnce(response('{"concept":"CPU scheduling"}'));
    const provider = adaption(scope, new AbortController().signal);
    const input = { keywords: ["quantum", "process"] };
    await expect(Promise.all([provider.json("map", "Map concepts.", input, contract), provider.json("map", "Map concepts.", input, contract)]))
      .resolves.toEqual([{ concept: "CPU scheduling" }, { concept: "CPU scheduling" }]);
    expect(fetchFixture).toHaveBeenCalledOnce();
    for (const [filter] of vi.mocked(Cache.findOne).mock.calls) {
      expect(filter).toMatchObject({ ...scope, key: expect.any(String), expires: { $gt: expect.any(Date) } });
    }
  });

  it("reuses valid cache responses without reserving billed inference calls", async () => {
    vi.mocked(Cache.findOne).mockReturnValue({ lean: async () => ({ response: { concept: "Paging" } }) } as unknown as ReturnType<typeof Cache.findOne>);
    const reserve = vi.fn(async () => {});
    await expect(adaption(scope, new AbortController().signal, reserve).json("parse", "Extract.", "Page question", contract)).resolves.toEqual({ concept: "Paging" });
    expect(fetchFixture).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
    expect(Usage.updateOne).toHaveBeenCalledWith(expect.objectContaining({ userId: scope.userId }), expect.objectContaining({ $inc: { cacheHits: 1 } }), { upsert: true });
  });
});

describe("Adaption response parsing and cache identity", () => {
  it("joins only output text and handles incomplete responses without accepting partial academic data", () => {
    const value = {
      status: "completed", output: [
        { type: "reasoning", content: [{ type: "output_text", text: "internal" }] },
        { type: "message", content: [{ type: "output_text", text: '{"concept":' }, { type: "output_text", text: '"Paging"}' }] },
      ],
    };
    expect(parseAcademicJson(responseText(value).text)).toEqual({ concept: "Paging" });
    expect(() => responseText({ ...value, status: "incomplete" })).toThrow("incomplete");
    expect(() => responseText({ status: "completed", output: [{ type: "reasoning" }] })).toThrow("did not return answer text");
  });

  it("changes cache keys when model, task, instructions, context or output allowance changes", () => {
    const key = cacheKey("model-a", "map", "prompt", "context", 500);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(cacheKey("model-a", "map", "prompt", "context", 500)).toBe(key);
    for (const different of [
      cacheKey("model-b", "map", "prompt", "context", 500),
      cacheKey("model-a", "groups", "prompt", "context", 500),
      cacheKey("model-a", "map", "changed", "context", 500),
      cacheKey("model-a", "map", "prompt", "changed", 500),
      cacheKey("model-a", "map", "prompt", "context", 800),
    ]) expect(different).not.toBe(key);
  });
});
