import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { textPdf } from "../fixtures/pdf";

const base = process.env.EXAMLENS_TEST_URL ? new URL(process.env.EXAMLENS_TEST_URL).origin : `http://127.0.0.1:${process.env.EXAMLENS_TEST_PORT ?? 3191}`;
const origin = { Origin: base };
const live = process.env.EXAMLENS_TEST_LIVE === "1";
const password = randomUUID();
type Job = { _id: string; type: string; status: string; error?: string };
type View = {
  workspace: { name: string };
  documents: { _id: string; filename: string; stage: string; error?: string }[];
  jobs: Job[];
  topics: { id: string; title: string }[];
  analysis?: { data: { provider: string; questionCount: number; ranking: { title: string; frequency: number; evidence: unknown[] }[] } };
  mocks: { data: { provider: string; marks: number; sections: unknown[] } }[];
  plan?: { _id: string; data: { tasks: { id: string; done: boolean }[] } };
  backtest?: { data: { folds: unknown[]; summary: unknown[] } };
};

async function signup(api: APIRequestContext, name: string) {
  const signup = await api.post("/api/auth/sign-up/email", { headers: origin, data: { name, email: `exam-check+${randomUUID()}@example.com`, password } });
  expect(signup.status(), await signup.text()).toBe(200);
}

test("a private workspace processes PDFs, validates predictions and survives reopening", async ({ page, browser }) => {
  test.setTimeout(180000);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Stop guessing what to study");
  await page.goto("/sign-in?mode=signup");
  await page.getByLabel("Name", { exact: true }).fill("Journey Student");
  await page.getByLabel("Email").fill(`exam-check+${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/app");
  await page.getByRole("button", { name: "New workspace" }).first().click();
  await page.getByLabel("Exam name").fill("Operating Systems final");
  await page.getByLabel("Subject", { exact: true }).fill("Operating Systems");
  await page.getByLabel("Expected exam marks").fill("10");
  await page.getByLabel("Exam duration in minutes").fill("60");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(/\/app\/[\da-f]{24}$/);
  const workspacePath = new URL(page.url()).pathname;
  const url = `/api/workspaces/${workspacePath.split("/").at(-1)}`;
  const read = async () => await (await page.request.get(url)).json() as View;

  const student = await browser.newContext();
  try {
    await signup(student.request, "Different Student");
    expect((await student.request.get(url)).status()).toBe(404);
    expect((await student.request.patch(url, { headers: origin, data: { name: "Wrong owner" } })).status()).toBe(404);
  } finally {
    await student.request.post("/api/auth/delete-user", { headers: origin, data: { password } });
    await student.close();
  }
  expect((await page.request.patch(url, { headers: { Origin: "https://example.com" }, data: { name: "Cross-origin" } })).status()).toBe(403);

  const exam = [
    ["Explain virtual memory paging.", "Describe preemptive CPU scheduling."],
    ["Explain the benefits of a page table.", "Compare two scheduling policies."],
    ["Explain page faults under memory pressure in a draft scenario.", "Explain scheduling with time slices."],
  ];
  await page.getByRole("link", { name: "Documents", exact: true }).click();
  async function upload(name: string, kind: string, year: number, lines: string[]) {
    await page.getByRole("button", { name: "Upload documents", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Upload documents" });
    await dialog.getByLabel("Choose document files").setInputFiles({ name, mimeType: "application/pdf", buffer: textPdf([lines]) });
    await dialog.getByLabel("Document kind").selectOption(kind);
    await dialog.getByText("Optional metadata for selected files").click();
    await dialog.getByLabel("Examination year").fill(String(year));
    if (kind === "Historical paper") {
      await dialog.getByLabel("Maximum marks").fill("10");
      await dialog.getByLabel("Duration in minutes").fill("60");
    }
    await dialog.getByRole("button", { name: "Upload 1 file" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  }
  for (const [index, questions] of exam.entries()) {
    await upload(`exam-${2021 + index}.pdf`, "Historical paper", 2021 + index, [
      "Operating Systems examination", `1. ${questions[0]} (5 marks)`, `2. ${questions[1]} (5 marks)`,
    ]);
  }
  await upload("official-syllabus.pdf", "Current syllabus", 2020, ["Operating Systems syllabus", "Unit 1 Memory management: Memory", "Unit 2 Process management: Scheduling"]);

  async function job(click: () => Promise<void>) {
    const response = page.waitForResponse(res => new URL(res.url()).pathname === url + "/jobs" && res.request().method() === "POST");
    await click();
    const queued = await response;
    const queuedData = await queued.json();
    expect(queued.status(), JSON.stringify(queuedData)).toBe(202);
    let terminal: Job | undefined;
    await expect.poll(async () => {
      terminal = (await read()).jobs.find(job => job._id === queuedData.id);
      return terminal?.status ?? "";
    }, { timeout: live ? 65000 : 20000, intervals: [200, 400, 750] }).toMatch(/^(succeeded|failed|cancelled)$/);
    expect(terminal?.status, terminal?.error).toBe("succeeded");
  }

  await job(() => page.getByRole("button", { name: "Process documents", exact: true }).click());
  const data = await read();
  expect(data.documents.filter(d => ["Ready", "Awaiting review"].includes(d.stage))).toHaveLength(4);
  if (!live) expect(data.documents.filter(d => d.stage === "Awaiting review")).toHaveLength(1);
  const questions = await (await page.request.get(url + "/questions")).json() as { questions: { _id: string; documentId: string; page: number; text: string; marks: number; topicIds: string[]; status: string; type: string }[] };
  expect(questions.questions).toHaveLength(6);
  const pending = questions.questions.find(q => /page faults/i.test(q.text))!;
  const source = await page.request.get(url + `/documents/${pending.documentId}/pages/${pending.page}`);
  expect((await source.json()).text).toContain("page faults");
  await page.getByRole("link", { name: "Important Questions", exact: true }).click();
  await page.getByLabel("Search extracted questions").fill("page faults");
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByText("Read extracted page text", { exact: true }).click();
  await expect(page.getByText("Operating Systems examination", { exact: false }).last()).toBeVisible();
  await page.getByRole("dialog").getByLabel("Review status").selectOption("approved");
  await page.getByRole("button", { name: "Save review" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("link", { name: "Analysis", exact: true }).click();
  await job(() => page.getByRole("button", { name: "Run analysis", exact: true }).click());
  const analysis = (await read()).analysis?.data;
  expect(analysis?.provider).toBe(live ? "Adaption" : "Test fixture");
  expect(analysis?.questionCount).toBeGreaterThanOrEqual(live ? 4 : 6);
  expect(analysis?.ranking[0].frequency).toBeGreaterThanOrEqual(live ? 1 : 3);
  expect(analysis?.ranking[0].evidence.length).toBeGreaterThanOrEqual(live ? 1 : 3);

  await page.getByRole("link", { name: "Mock Papers", exact: true }).click();
  await page.getByLabel("Questions to answer").fill("2");
  await page.getByLabel("Questions offered").fill("2");
  await page.getByLabel("Marks per answer").fill("5");
  await job(() => page.getByRole("button", { name: "Generate mock paper" }).click());
  const mocks = (await read()).mocks;
  expect(mocks[0].data.marks).toBe(10);
  expect(mocks[0].data.provider).toBe(live ? "Adaption" : "Test fixture");
  await expect(page.getByRole("heading", { name: "Operating Systems practice examination" })).toBeVisible();
  await page.getByRole("link", { name: "Study Planner", exact: true }).click();
  await page.getByRole("button", { name: "3 days", exact: true }).click();
  await page.getByLabel("Minutes per day").fill("60");
  await job(() => page.getByRole("button", { name: "Generate plan" }).click());
  const plan = (await read()).plan!;
  expect(plan.data.tasks.length).toBeGreaterThan(3);
  await page.getByRole("checkbox").first().click();
  await expect.poll(async () => (await read()).plan?.data.tasks[0].done).toBe(true);
  await expect(page.getByRole("checkbox").first()).toBeChecked();
  await page.getByRole("link", { name: "Validation", exact: true }).click();
  await page.getByLabel("Top K topics").fill("2");
  await job(() => page.getByRole("button", { name: "Run backtest" }).click());
  expect((await read()).backtest?.data.folds).toHaveLength(1);
  if (live) console.log("Live journey holdout metrics (synthetic sources): " + JSON.stringify((await read()).backtest?.data.summary));
  await page.getByRole("link", { name: "My Exams", exact: true }).first().click();
  await page.getByRole("link", { name: /Operating Systems final/ }).click();
  await page.getByRole("link", { name: "Analysis", exact: true }).click();
  await page.waitForURL(url => url.searchParams.get("view") === "analysis");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Topic rankings" })).toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Delete workspace", exact: true }).click();
  await page.getByRole("button", { name: "Confirm deletion", exact: true }).click();
  await expect.poll(async () => (await page.request.get(url)).status(), { timeout: 20000 }).toBe(404);
  await expect.poll(async () => {
    const result = await page.request.post("/api/auth/delete-user", { headers: origin, data: { password } });
    return result.ok() || result.status() === 401;
  }).toBe(true);
});

test("public demo loads at mobile width and displays real synthetic evidence", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("link", { name: /demo/i }).first().click();
  await expect(page).toHaveURL(/\/demo/);
  await expect(page.getByText(/Operating Systems/).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
