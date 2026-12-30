"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, BarChart3, BookMarked, CalendarDays, ChevronRight, ClipboardList, FileText, FlaskConical, FolderOpen, LayoutDashboard, Menu, Moon, Settings, Sun, X } from "lucide-react";
import { Brand } from "./brand";
import { Button, ButtonLink, Tag } from "./ui";
import { labels, views, type View } from "./workspace-types";

const viewIcons = {
  overview: LayoutDashboard, documents: FileText, analysis: BarChart3, questions: BookMarked,
  mock: ClipboardList, planner: CalendarDays, validation: FlaskConical, settings: Settings,
};

function ThemeButton() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const value = localStorage.getItem("examlens-theme");
    if (value === "dark") {
      document.documentElement.dataset.theme = "dark";
      setDark(true);
    }
  }, []);
  return <Button className="el-btn-icon" styleType="quiet" aria-label={dark ? "Use light theme" : "Use dark theme"} onClick={() => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("examlens-theme", next);
    setDark(!dark);
  }}>{dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}</Button>;
}

export function WorkspaceShell({ base, subject, view, demo, children, topActions }: { base?: string; subject?: string; view?: View; demo?: boolean; children: ReactNode; topActions?: ReactNode }) {
  const [mobileOpen, showMobile] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  function closeMenu() { restoreFocus.current = true; showMobile(false); }
  useEffect(() => {
    if (mobileOpen) close.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      menu.current?.focus();
    }
  }, [mobileOpen]);
  const nav = <><Link href="/app" className="el-nav-link" aria-current={!base ? "page" : undefined} onClick={() => showMobile(false)}><FolderOpen size={17} aria-hidden="true" />My Exams</Link>
    {base && <div>
      <p className="el-nav-label" style={{ marginTop: 17 }}>Workspace</p>
      <nav aria-label="Workspace">
        {views.map(item => {
          const Icon = viewIcons[item];
          return <Link key={item} className="el-nav-link" href={item === "overview" ? base : `${base}?view=${item}`} aria-current={item === view ? "page" : undefined} onClick={() => showMobile(false)}>
            <Icon size={17} strokeWidth={1.8} aria-hidden="true" />{labels[item]}
          </Link>;
        })}
      </nav>
    </div>}
    {!base && <Link href="/demo" className="el-nav-link" onClick={() => showMobile(false)}><LayoutDashboard size={17} aria-hidden="true" />Demo workspace</Link>}</>;
  return <div className="el-workbench el-shell">
    <aside className="el-sidebar" data-open={mobileOpen} aria-label="Application navigation" onKeyDown={event => { if (event.key === "Escape" && mobileOpen) closeMenu(); }}>
      <div className="el-side-brand"><Link href="/" aria-label="ExamLens AI home"><Brand /></Link>
        <button ref={close} type="button" className="el-btn el-btn-quiet el-btn-icon el-mobile-menu" aria-label="Close menu" onClick={closeMenu}><X size={19} aria-hidden="true" /></button>
      </div>
      <div>{nav}</div>
      <div className="el-side-bottom">
        {demo && <Link href="/app" className="el-nav-link"><ArrowUpRight size={17} aria-hidden="true" />Create a workspace</Link>}
        <div className="el-side-footer"><span className="el-studio-mark" aria-hidden="true">IR</span><div><strong>IR Interactive Studios</strong><span>ExamLens AI</span></div></div>
      </div>
    </aside>
    <div style={{ minWidth: 0 }} inert={mobileOpen || undefined}>
      <header className="el-topbar">
        <div className="el-crumbs">
          <button type="button" ref={menu} className="el-btn el-btn-quiet el-btn-icon el-mobile-menu" aria-label="Open menu" aria-expanded={mobileOpen} onClick={() => showMobile(true)}><Menu size={19} aria-hidden="true" /></button>
          <Link href="/app" className="el-skip-responsive">My Exams</Link>
          {subject && <><ChevronRight size={13} aria-hidden="true" /><span>{subject}</span></>}
        </div>
        <div className="el-actions">
          {demo && <Tag tone="violet">Synthetic demo</Tag>}
          {topActions}
          <ThemeButton />
        </div>
      </header>
      <main className="el-main" id="workspace-main">{children}</main>
    </div>
  </div>;
}

export function WorkspaceEmptyActions({ base, demo, view }: { base: string; demo: boolean; view: View }) {
  return <ButtonLink href={demo ? `${base}?view=${view}` : `${base}?view=documents`} primary>{demo ? `Open ${labels[view].toLowerCase()}` : "Open documents"}</ButtonLink>;
}
