import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { runWorkers } from "./server/jobs";

if (existsSync(".env.local")) loadEnvFile(".env.local");
if (existsSync(".env")) loadEnvFile(".env");
const controller = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => controller.abort());
runWorkers(controller.signal).then(() => process.exit(0)).catch(error => {
  console.error(JSON.stringify({
    event: "worker.startup_failed",
    name: error instanceof Error ? error.name : "UnknownError",
    code: typeof error?.code === "number" ? error.code : undefined,
    configuration: error?.name === "Error" && /^(Invalid server configuration|Incompatible MongoDB index)/.test(String(error?.message)) ? error.message : undefined,
  }));
  process.exit(1);
});
