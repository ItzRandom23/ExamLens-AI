import { defineConfig, devices } from "@playwright/test";

const port = process.env.EXAMLENS_TEST_PORT ?? "3191";
const localUrl = `http://127.0.0.1:${port}`;
const url = process.env.EXAMLENS_TEST_URL ? new URL(process.env.EXAMLENS_TEST_URL).origin : localUrl;
export default defineConfig({
  testDir: "./tests/e2e", timeout: 90000, workers: 1,
  use: { baseURL: url, trace: "retain-on-failure", actionTimeout: 12000, navigationTimeout: 20000 },
  webServer: process.env.EXAMLENS_TEST_URL ? undefined : { command: "pnpm exec tsx tests/e2e-server.ts", url: localUrl + "/api/ready", timeout: 90000, reuseExistingServer: false },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
