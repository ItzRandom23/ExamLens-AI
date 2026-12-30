import { loadEnvFile } from "node:process";
import { existsSync } from "node:fs";
import { initIndexes } from "../src/server/db";
if (existsSync(".env.local")) loadEnvFile(".env.local");
if (existsSync(".env")) loadEnvFile(".env");
initIndexes().then(() => { console.log("MongoDB indexes ready"); process.exit(0); })
  .catch(() => { console.error("Could not initialise MongoDB indexes. Check MONGODB_URI and permissions."); process.exit(1); });
