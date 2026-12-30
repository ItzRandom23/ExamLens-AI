"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createAuthClient } from "better-auth/react";
import { ArrowLeft, ArrowRight, LogOut, Trash2 } from "lucide-react";
import { workspaceInput, type WorkspaceInput } from "@/domain/schema";
import { Brand } from "./brand";
import { Button, ButtonLink, Dialog, Field, Notice, Tag, json, message } from "./ui";
import { PageHead } from "./insights";
import type { WorkspaceAction, WorkspaceData } from "./workspace-types";

export const authClient = createAuthClient();

export function SignIn({ signup, google }: { signup: boolean; google: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email"));
    const password = String(fields.get("password"));
    try {
      const result = signup ? await authClient.signUp.email({ email, password, name: String(fields.get("name")) }) : await authClient.signIn.email({ email, password });
      if (result.error) { setError(result.error.message ?? "Unable to access your account."); return; }
      router.replace("/app");
      router.refresh();
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  async function useGoogle() {
    setError("");
    setBusy(true);
    try {
      const result = await authClient.signIn.social({ provider: "google", callbackURL: "/app" });
      if (result.error) setError(result.error.message ?? "Could not continue with Google.");
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  return <main className="el-signin el-workbench">
    <div className="el-signin-content">
      <Link href="/" aria-label="ExamLens AI home"><Brand /></Link>
      <form className="el-signin-form" onSubmit={submit}>
        <h1 className="el-title">{signup ? "Create your account" : "Sign in"}</h1>
        <p className="el-muted">Keep your exam workspaces and study progress in one place.</p>
        {signup && <Field label="Name"><input className="el-input" name="name" autoComplete="name" maxLength={140} required /></Field>}
        <Field label="Email"><input className="el-input" type="email" name="email" autoComplete="email" maxLength={254} required /></Field>
        <Field label="Password"><input className="el-input" type="password" name="password" autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 10 : 1} maxLength={128} required /></Field>
        {signup && <p className="el-muted el-small">Use at least 10 characters.</p>}
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" styleType="primary" busy={busy}>{signup ? "Create account" : "Sign in"}<ArrowRight size={16} aria-hidden="true" /></Button>
        {google && <Button disabled={busy} onClick={() => { void useGoogle(); }}>Continue with Google</Button>}
        <p>{signup ? "Already have an account?" : "New to ExamLens?"}{" "}<Link href={signup ? "/sign-in" : "/sign-in?mode=signup"} className="el-link">{signup ? "Sign in" : "Create an account"}</Link></p>
      </form>
      <div className="el-actions"><Link href="/" className="el-link"><ArrowLeft size={15} aria-hidden="true" />Home</Link><Link href="/demo" className="el-link">Explore the demo</Link></div>
    </div>
    <aside className="el-signin-art"><Tag tone="violet">Exam preparation</Tag><h2>Know what matters before your next exam.</h2><p>IR Interactive Studios</p></aside>
  </main>;
}

export function WorkspaceForm({ initial, submit, button, busy }: {
  initial?: WorkspaceInput; submit: (value: WorkspaceInput) => Promise<void>; button: string; busy: boolean;
}) {
  const [error, setError] = useState("");
  return <form className="el-form" onSubmit={async event => {
    event.preventDefault();
    setError("");
    const fields = new FormData(event.currentTarget);
    const input = workspaceInput.safeParse(Object.fromEntries([...fields.entries()].filter(([, value]) => value !== "")));
    if (!input.success) { setError(input.error.issues[0]?.message ?? "Check the workspace details."); return; }
    try { await submit(input.data); } catch (err) { setError(message(err)); }
  }}>
    <div className="el-fields">
      <Field label="Exam name"><input type="text" name="name" className="el-input" placeholder="Semester 4 final" defaultValue={initial?.name} maxLength={140} required /></Field>
      <Field label="Subject"><input type="text" name="subject" className="el-input" placeholder="Operating Systems" defaultValue={initial?.subject} maxLength={140} required /></Field>
      <Field label="University or board"><input type="text" name="institution" className="el-input" defaultValue={initial?.institution} maxLength={140} /></Field>
      <Field label="Programme"><input type="text" name="programme" className="el-input" defaultValue={initial?.programme} maxLength={140} /></Field>
      <Field label="Semester or class"><input type="text" name="semester" className="el-input" defaultValue={initial?.semester} maxLength={140} /></Field>
      <Field label="Subject code"><input type="text" name="code" className="el-input" defaultValue={initial?.code} maxLength={140} /></Field>
      <Field label="Exam type"><input type="text" name="examType" className="el-input" defaultValue={initial?.examType ?? "University exam"} maxLength={140} required /></Field>
      <Field label="Upcoming exam date"><input type="date" name="date" className="el-input" defaultValue={initial?.date} /></Field>
      <Field label="Study minutes per day"><input type="number" name="minutes" className="el-input" min="15" max="720" defaultValue={initial?.minutes} /></Field>
      <Field label="Expected exam marks"><input type="number" name="marks" className="el-input" min="1" max="300" defaultValue={initial?.marks} /></Field>
      <Field label="Exam duration in minutes"><input type="number" name="duration" className="el-input" min="15" max="480" defaultValue={initial?.duration} /></Field>
    </div>
    {error && <Notice tone="error">{error}</Notice>}
    <div className="el-actions"><Button type="submit" styleType="primary" busy={busy}>{button}</Button></div>
  </form>;
}

export function AccountActions({ compact = false, disabled = false }: { compact?: boolean; disabled?: boolean }) {
  const [error, setError] = useState("");
  const [accountBusy, setAccountBusy] = useState(false);
  const [mode, setMode] = useState<"account" | "delete">();
  const router = useRouter();
  async function signOut() {
    setAccountBusy(true);
    setError("");
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error(result.error.message);
      router.replace("/sign-in");
    } catch (err) { setError(message(err)); }
    finally { setAccountBusy(false); }
  }

  async function removeAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountBusy(true);
    setError("");
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    try {
      const result = await authClient.deleteUser({ ...(password ? { password } : {}) });
      if (result.error) throw new Error(result.error.message ?? "Could not delete account. Check that no workspace jobs are running.");
      router.replace("/");
    } catch (err) { setError(message(err)); }
    finally { setAccountBusy(false); }
  }
  const controls = <>
    <Button busy={accountBusy} onClick={() => { void signOut(); }}><LogOut size={16} aria-hidden="true" />Sign out</Button>
    <Button styleType="danger" disabled={disabled} onClick={() => { setError(""); setMode("delete"); }}>Delete account</Button>
  </>;
  return <>
    {compact ? <Button onClick={() => { setError(""); setMode("account"); }}>Account</Button> : controls}
    {error && !mode && <Notice tone="error">{error}</Notice>}
    {mode === "account" && <Dialog title="Account" onClose={() => setMode(undefined)}><div className="el-lines">
      {error && <Notice tone="error">{error}</Notice>}
      <div className="el-actions">{controls}</div>
    </div></Dialog>}
    {mode === "delete" && <Dialog title="Delete account?" onClose={() => setMode(undefined)}>
      <form className="el-form" onSubmit={removeAccount}>
        <p>This permanently deletes your account and all private exam workspaces, along with their papers and results.</p>
        <Field label="Current password for email accounts"><input className="el-input" name="password" type="password" autoComplete="current-password" /></Field>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="el-actions"><Button onClick={() => setMode(undefined)}>Cancel</Button><Button type="submit" styleType="danger" busy={accountBusy}>Confirm deletion</Button></div>
      </form>
    </Dialog>}
  </>;
}

export function SettingsView({ data, demo, busy, act }: { data: WorkspaceData; demo: boolean; busy: boolean; act: WorkspaceAction }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function removeWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      await act(json("DELETE"), "");
      setConfirming(false);
      setNotice("Workspace deletion started. You can return to My Exams while the worker removes your data.");
    } catch (err) { setError(message(err)); }
  }
  return <>
    <PageHead title="Settings" description="Manage workspace details, data and account access." />
    <div className="el-grid">
      {notice && <Notice>{notice}</Notice>}
      {error && !confirming && <Notice tone="error">{error}</Notice>}
      {demo ? <Notice>The demonstration workspace contains public synthetic data. Create a private workspace to use your own sources.</Notice> : <>
        <section className="el-card el-card-pad"><header className="el-card-head"><h2>Workspace details</h2></header>
          <WorkspaceForm initial={data.workspace} button="Save workspace" busy={busy} submit={async value => {
            await act(json("PATCH", value), "");
            setNotice("Workspace details saved.");
          }} />
        </section>
        <section className="el-card el-card-pad"><header className="el-card-head"><div><h2>Adaption usage</h2><p className="el-muted el-small">Provider-reported usage for your account, where available.</p></div><Tag tone={data.adaptionReady ? "teal" : "amber"}>{data.adaptionReady ? "Configured" : "Credentials required"}</Tag></header>
          {data.usage?.length ? <div className="el-table-scroll"><table className="el-table"><thead><tr><th>Day</th><th>Model</th><th>Requests</th><th>Input</th><th>Output</th><th>Cache hits</th></tr></thead><tbody>
            {data.usage.map((item, i) => <tr key={i}><td>{item.day}</td><td>{item.model}</td><td>{item.requests ?? "—"}</td><td>{item.input ?? "—"}</td><td>{item.output ?? "—"}</td><td>{item.cacheHits ?? "—"}</td></tr>)}
          </tbody></table></div> : <p className="el-muted">No AI usage recorded yet.</p>}
          <p className="el-small el-muted">Relevant extracted content may be sent to Adaption. Provider data handling is governed by its policies. <a className="el-link" href="https://adaptionlabs.ai/privacy-policy" target="_blank" rel="noreferrer">Adaption privacy policy</a></p>
        </section>
        <section className="el-card el-card-pad"><header className="el-card-head"><h2>Account and data</h2></header><div className="el-actions">
          <AccountActions disabled={busy} />
          <Button styleType="danger" disabled={busy} onClick={() => { setError(""); setConfirming(true); }}><Trash2 size={16} aria-hidden="true" />Delete workspace</Button>
        </div></section>
      </>}
      <div><ButtonLink href="/app">My Exams</ButtonLink></div>
    </div>
    {confirming && <Dialog title="Delete workspace?" onClose={() => setConfirming(false)}>
      <form className="el-form" onSubmit={removeWorkspace}>
        <p>This permanently deletes the workspace, uploaded papers, extracted text and associated results.</p>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="el-actions"><Button onClick={() => setConfirming(false)}>Cancel</Button><Button type="submit" styleType="danger" busy={busy}>Confirm deletion</Button></div>
      </form>
    </Dialog>}
  </>;
}
