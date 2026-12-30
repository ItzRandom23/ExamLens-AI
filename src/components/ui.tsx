"use client";

import Link from "next/link";
import { X, CircleAlert, LoaderCircle, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";

export class RequestError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const body = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) throw new RequestError(body?.error ?? "Could not complete the request. Please try again.", response.status);
  return body as T;
}

export function json(method: string, body?: object): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) };
}

export const message = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Please try again.";

export function Button({ children, styleType = "", busy = false, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { styleType?: string; busy?: boolean }) {
  return <button type="button" {...props} disabled={props.disabled || busy} className={`el-btn ${styleType ? `el-btn-${styleType}` : ""} ${className}`}>
    {busy && <LoaderCircle size={16} className="el-spinner" aria-hidden="true" />}{children}
  </button>;
}

export function ButtonLink({ href, children, primary = false }: { href: string; children: ReactNode; primary?: boolean }) {
  return <Link href={href} className={`el-btn${primary ? " el-btn-primary" : ""}`}>{children}</Link>;
}

export function Tag({ children, tone = "" }: { children: ReactNode; tone?: string }) {
  return <span className={`el-tag${tone ? ` el-tag-${tone}` : ""}`}>{children}</span>;
}

export function Field({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return <label className={`el-label${full ? " el-span" : ""}`}>{label}{children}</label>;
}

export function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="el-dialog" aria-labelledby={id} onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="el-dialog-head"><h2 id={id}>{title}</h2><Button styleType="quiet" className="el-btn-icon" aria-label="Close dialog" onClick={onClose}><X size={18} aria-hidden="true" /></Button></div>
    {children}
  </dialog>;
}

export function Empty({ icon: Icon, title, children, actions }: { icon: LucideIcon; title: string; children: ReactNode; actions?: ReactNode }) {
  return <section className="el-card el-empty">
    <span className="el-icon-tile"><Icon size={18} aria-hidden="true" /></span>
    <h2 className="el-block-title">{title}</h2><p className="el-muted">{children}</p>
    {actions && <div className="el-actions">{actions}</div>}
  </section>;
}

export function Notice({ children, tone = "" }: { children: ReactNode; tone?: "error" | "warning" | "" }) {
  return <div className={`el-banner ${tone ? `el-banner-${tone}` : ""}`} role={tone === "error" ? "alert" : "status"}>{children}</div>;
}

export function Loading({ label = "Loading workspace" }: { label?: string }) {
  return <div className="el-lines" role="status"><span className="sr-only">{label}</span><div className="el-skeleton" /><div className="el-skeleton" /><div className="el-skeleton" /></div>;
}

export function ErrorState({ children, retry }: { children: ReactNode; retry: () => void }) {
  return <Empty title="Connection interrupted" icon={CircleAlert} actions={<Button onClick={retry}>Try again</Button>}>{children}</Empty>;
}

export function percentage(value: number | null) {
  return value === null ? "Unavailable" : `${Math.round(value * 100)}%`;
}
