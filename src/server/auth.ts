import { betterAuth } from "better-auth/minimal";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { config, AppError } from "./config";
import { nativeDb } from "./db";
import { deleteAccountResources } from "./resources";

let instance: ReturnType<typeof buildAuth> | undefined;

function buildAuth() {
  const env = config();
  if (!env.AUTH_SECRET) throw new AppError("Set AUTH_SECRET to enable private workspaces.", 503);
  return betterAuth({
    appName: "ExamLens AI", baseURL: env.APP_URL, secret: env.AUTH_SECRET,
    database: mongodbAdapter(nativeDb()),
    emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 128 },
    socialProviders: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } } : {},
    user: { modelName: "users", deleteUser: { enabled: true, beforeDelete: async user => deleteAccountResources(user.id) } },
    account: { modelName: "accounts" },
    session: { modelName: "sessions", expiresIn: 60 * 60 * 24 * 7 },
    advanced: { useSecureCookies: env.APP_URL.startsWith("https://") },
    rateLimit: { enabled: true, window: 60, max: 60, storage: "database", modelName: "rateLimits" },
    onAPIError: { onError: () => console.error(JSON.stringify({ event: "auth.error" })) },
  });
}

export const getAuth = () => instance ??= buildAuth();
