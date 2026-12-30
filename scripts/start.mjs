import { cpSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { loadEnvFile } from "node:process";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) loadEnvFile(file);
}

const build = process.env.EXAMLENS_NEXT_DIST ?? ".next";
const server = resolve(build, "standalone", "server.js");
if (!existsSync(server)) {
  console.error("The standalone web build is missing. Run pnpm build first.");
  process.exit(1);
}
cpSync(resolve(build, "static"), resolve(build, "standalone", ".next", "static"), { recursive: true });
if (existsSync("public")) cpSync("public", resolve(build, "standalone", "public"), { recursive: true });

const applicationUrl = new URL(process.env.APP_URL ?? "http://localhost:3000");
process.env.PORT ??= applicationUrl.port || "3000";
process.env.HOSTNAME = process.env.EXAMLENS_BIND ?? "127.0.0.1";
createRequire(import.meta.url)(server);
