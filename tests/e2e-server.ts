import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { MongoMemoryServer } from "mongodb-memory-server";
import { runWorkers } from "../src/server/jobs";
import { testProvider } from "./fixtures/academic-provider";

async function main() {
  const controller = new AbortController();
  const mongo = await MongoMemoryServer.create();
  const host = "127.0.0.1";
  const port = process.env.EXAMLENS_TEST_PORT ?? "3191";
  const live = process.env.EXAMLENS_TEST_LIVE === "1";
  if (live && existsSync(".env.local")) loadEnvFile(".env.local");
  if (live && !process.env.ADAPTION_API_KEY) throw new Error("Configure a local ADAPTION_API_KEY before running the opt-in live journey.");
  Object.assign(process.env, {
    MONGODB_URI: mongo.getUri(), MONGODB_DB: "examlens_e2e",
    AUTH_SECRET: "playwright-fixture-secret-0000-not-for-deployment",
    APP_URL: `http://${host}:${port}`, ADAPTION_API_KEY: live ? process.env.ADAPTION_API_KEY : "fixture-provider-enabled",
  });
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const useProduction = process.env.EXAMLENS_TEST_PRODUCTION === "1";
  if (!useProduction) process.env.EXAMLENS_NEXT_DIST = ".next-e2e";
  const command = useProduction ? [resolve("scripts/start.mjs")] : [next, "dev", "-H", host, "-p", port];
  const app = spawn(process.execPath, command, { stdio: "inherit", env: { ...process.env, EXAMLENS_BIND: host, PORT: port } });
  async function finish(code = 0) {
    if (controller.signal.aborted) return;
    controller.abort();
    app.kill();
    await mongo.stop();
    process.exit(code);
  }
  app.once("exit", code => void finish(code ?? 0));
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => void finish());
  await runWorkers(controller.signal, live ? undefined : () => testProvider);
}

main().catch(error => { console.error(error); process.exit(1); });
