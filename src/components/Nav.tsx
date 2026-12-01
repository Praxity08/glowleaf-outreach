"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LogoMark } from "./Logo";

export type SystemStatus = { email: "gmail" | "sandbox"; ai: "gemini" | "rules"; storage: "postgres" | "file" };

const LINKS = [
  { href: "/", label: "Campaigns", match: (p: string) => p === "/" || p.startsWith("/campaigns") },
  { href: "/conversations", label: "Conversations", match: (p: string) => p.startsWith("/conversations") },
  { href: "/voice", label: "Voice guide", match: (p: string) => p.startsWith("/voice") },
  { href: "/brand", label: "Brand", match: (p: string) => p.startsWith("/brand") },
  { href: "/how-it-works", label: "How it works", match: (p: string) => p.startsWith("/how-it-works") },
];

/** A small "Navigation" pill that grows into the full nav bar on hover, focus or tap. */
export function Nav() {
  const path = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [system, setSystem] = useState<SystemStatus | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && j && setSystem(j.system ?? j))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setOpen(false), 0);
    return () => clearTimeout(t);
  }, [path]);

  const enter = () => {
    if (timer.current) clearTimeout(timer.current);
    setOpen(true);
  };
  const leave = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), 250);
  };

  return (
    <div
      className={`nav-zone ${open ? "open" : ""}`}
      onMouseEnter={enter}
      onMouseLeave={leave}
      onFocus={enter}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) leave();
      }}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
    >
      <div className="nav-hot" />
      <button className="nav-handle" onClick={() => setOpen((o) => !o)} aria-label="Open navigation" aria-expanded={open} tabIndex={open ? -1 : 0}>
        <span className="nav-burger" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        Navigation
        <span className="nav-caret gl-anim" aria-hidden="true">
          ▾
        </span>
      </button>
      <nav className="nav-bar" aria-label="Main">
        <Link href="/" className="nav-home" aria-label="glowleaf home">
          <LogoMark />
          <span>glowleaf</span>
        </Link>
        <div className="nav-links">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={l.match(path) ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </div>
        {system && (
          <div className="nav-chips">
            <span className={`chip ${system.email === "gmail" ? "ok" : "info"}`} title="Where emails go">
              Email: {system.email === "gmail" ? "Live (Gmail)" : "Sandbox"}
            </span>
            <span className={`chip ${system.ai === "gemini" ? "ok" : "info"}`} title="How creator replies are read">
              Reply reader: {system.ai === "gemini" ? "Gemini + rules" : "Rules"}
            </span>
          </div>
        )}
      </nav>
    </div>
  );
}
