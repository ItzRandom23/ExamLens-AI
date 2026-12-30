import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { adaptionRequest, inferenceBody, listAdaptionModels, parseAcademicJson, responseText } from "../src/server/adaption";
import { z } from "zod";
import { config } from "../src/server/config";

async function main() {
  if (existsSync(".env.local")) loadEnvFile(".env.local");
  if (existsSync(".env")) loadEnvFile(".env");
  const model = config().ADAPTION_MODEL;
  const models = await listAdaptionModels();
  if (!models.includes(model)) throw new Error("The configured model is absent from the organisation's model list.");
  const reply = responseText(await adaptionRequest("/api/v1/responses",
    inferenceBody(model, 'Return exactly one JSON object {"definition":"..."} with a short academic definition.', "Define an operating system.", 1000)));
  const answer = z.object({ definition: z.string().min(12).max(400) }).parse(parseAcademicJson(reply.text));
  console.log(JSON.stringify({ authenticated: true, model: reply.model ?? model, usage: reply.usage, answer }));
}

main().catch(error => { console.error(error instanceof Error ? error.message : "Adaption smoke check failed."); process.exitCode = 1; });
