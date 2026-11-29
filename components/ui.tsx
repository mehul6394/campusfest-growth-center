"use client";
import React from "react";
export const inr = (n: number | null | undefined) => (n === null || n === undefined ? "—" : "₹" + Math.round(n).toLocaleString("en-IN"));
export const num = (n: number | null | undefined) => (n === null || n === undefined ? "—" : Math.round(n).toLocaleString("en-IN"));
export const pct = (n: number | null | undefined, d = 0) => (n === null || n === undefined ? "—" : (n * 100).toFixed(d) + "%");
export const CAMP_COLORS: Record<string, string> = { C01: "#F4A259", C02: "#D7263D", C03: "#B5179E", C04: "#0E9F6E", C05: "#14B8A6", C06: "#3D5AFE", C07: "#6366F1", UNATTRIBUTED: "#8E94A8" };

export function Card({ title, right, children, className = "" }: { title?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card p-4 ${className}`}>
      {(title || right) && <div className="mb-3 flex items-center justify-between gap-2"><h2 className="h-sec">{title}</h2>{right}</div>}
      {children}
    </section>
  );
}
export function Flag({ flag }: { flag: string }) {
  const m: Record<string, string> = { scale: "bg-good/10 text-good", change: "bg-warn/20 text-[#9a5a0b]", stop: "bg-bad/10 text-bad" };
  const icon: Record<string, string> = { scale: "▲", change: "◆", stop: "■" };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold uppercase ${m[flag] || "bg-lav"}`}>{icon[flag]} {flag}</span>;
}
export function Progress({ value, color = "#1D2340" }: { value: number; color?: string }) {
  return <div className="h-1.5 w-full rounded-full bg-[#EEF0F6]"><div className="h-1.5 rounded-full" style={{ width: `${Math.min(100, Math.max(0, value * 100))}%`, background: color }} /></div>;
}
export function Kpi({ label, value, sub, progress, tone = "ink", hint }: { label: string; value: string; sub?: React.ReactNode; progress?: number; tone?: "ink" | "good" | "bad" | "warn"; hint?: string }) {
  const c = { ink: "#1D2340", good: "#0E9F6E", bad: "#D7263D", warn: "#F4A259" }[tone];
  return (
    <div className="card p-4" title={hint}>
      <div className="text-xs font-semibold text-sub">{label}</div>
      <div className="mt-1 text-2xl font-extrabold tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-xs font-semibold" style={{ color: c }}>{sub}</div>}
      {progress !== undefined && <div className="mt-2"><Progress value={progress} color={c} /></div>}
    </div>
  );
}
export function Empty({ children }: { children: React.ReactNode }) { return <div className="py-8 text-center text-sm text-sub">{children}</div>; }
export function Spinner() { return <div className="flex items-center gap-2 text-sm text-sub"><span className="h-3 w-3 animate-spin rounded-full border-2 border-ink border-t-transparent" />Loading…</div>; }

export async function api<T = any>(url: string, opts?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...opts, headers: opts?.body && !(opts.body instanceof FormData) ? { "Content-Type": "application/json" } : undefined });
  const j = await r.json();
  if (!r.ok || j?.error) throw new Error(j?.error || r.statusText);
  return j;
}
