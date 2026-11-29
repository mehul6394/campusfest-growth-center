"use client";
import React, { useEffect, useRef, useState } from "react";
import { useApp } from "./AppContext";
import { api } from "./ui";

type Msg = { role: "user" | "model"; text: string; proposals?: any[]; trace?: any[]; note?: boolean };
const SUGGEST = [
  "How are we doing against target, and where is the biggest bottleneck?",
  "Which campaigns should we scale, change or stop? Show the numbers.",
  "If we move ₹30k from Paid Social to Student Referrals, what happens to the 2026 forecast?",
  "Why did registrations drop in early March?",
  "Create a task for the owner of the worst-performing campaign.",
  "How many unique people did our ads reach?",
];

function md(text: string) {
  const lines = text.split("\n");
  const out: React.ReactNode[] = []; let list: React.ReactNode[] = []; let ordered = false;
  const inline = (s: string, k: number) => {
    const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return <React.Fragment key={k}>{parts.map((p, i) => p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith("`") ? <code key={i}>{p.slice(1, -1)}</code> : p)}</React.Fragment>;
  };
  const flush = () => { if (list.length) { out.push(ordered ? <ol key={out.length}>{list}</ol> : <ul key={out.length}>{list}</ul>); list = []; } };
  lines.forEach((l, i) => {
    const b = l.match(/^\s*[-*•]\s+(.*)/); const n = l.match(/^\s*\d+[.)]\s+(.*)/);
    if (b || n) { const isO = !!n; if (list.length && isO !== ordered) flush(); ordered = isO; list.push(<li key={i}>{inline((b || n)![1], i)}</li>); return; }
    flush();
    if (/^#{1,4}\s/.test(l)) out.push(<p key={i}><strong>{l.replace(/^#+\s/, "")}</strong></p>);
    else if (l.trim()) out.push(<p key={i}>{inline(l, i)}</p>);
  });
  flush();
  return out;
}

export default function Copilot() {
  const { copilotOpen, setCopilotOpen, date, pendingPrompt, clearPrompt, bump } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Record<string, string>>({});
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { try { const s = localStorage.getItem("gc_chat"); if (s) setMsgs(JSON.parse(s)); } catch {} }, []);
  useEffect(() => { try { localStorage.setItem("gc_chat", JSON.stringify(msgs.slice(-40))); } catch {} end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, busy]);
  useEffect(() => { if (pendingPrompt && copilotOpen && !busy) { send(pendingPrompt); clearPrompt(); } }, [pendingPrompt, copilotOpen]); // eslint-disable-line

  async function send(text: string) {
    if (!text.trim() || busy) return;
    const next = [...msgs, { role: "user" as const, text }];
    setMsgs(next); setInput(""); setBusy(true);
    try {
      const r = await api("/api/chat", { method: "POST", body: JSON.stringify({ snapshot_date: date, messages: next.map((m) => ({ role: m.role, text: m.text })) }) });
      setMsgs([...next, { role: "model", text: r.reply, proposals: r.proposals, trace: r.trace }]);
    } catch (e: any) {
      setMsgs([...next, { role: "model", text: "⚠️ " + e.message }]);
    } finally { setBusy(false); }
  }
  async function confirm(p: any) {
    try {
      const r = await api("/api/actions", { method: "POST", body: JSON.stringify({ proposal: p }) });
      setDone((d) => ({ ...d, [p.id]: "✓ " + r.message }));
      setMsgs((m) => [...m, { role: "model", text: `Confirmed by user: ${r.message}`, note: true }]);
      bump();
    } catch (e: any) { setDone((d) => ({ ...d, [p.id]: "⚠️ " + e.message })); }
  }
  function dismiss(p: any) {
    setDone((d) => ({ ...d, [p.id]: "Dismissed" }));
    setMsgs((m) => [...m, { role: "model", text: `User dismissed the proposal: ${p.summary}`, note: true }]);
  }

  if (!copilotOpen) return null;
  return (
    <aside className="fixed bottom-0 right-0 top-[57px] z-40 flex w-full flex-col border-l border-[#E6E8F0] bg-white shadow-2xl sm:w-[440px]">
      <div className="flex items-center justify-between bg-ink px-4 py-3 text-white">
        <div>
          <div className="text-sm font-extrabold">✦ AI Growth Analyst & Copilot</div>
          <div className="text-[11px] text-[#CADCFC]">Grounded in live app data · snapshot {date}</div>
        </div>
        <div className="flex gap-1">
          <button className="rounded px-2 py-1 text-xs text-[#CADCFC] hover:bg-white/10" onClick={() => { setMsgs([]); setDone({}); }}>Clear</button>
          <button className="rounded px-2 py-1 text-lg leading-none hover:bg-white/10" onClick={() => setCopilotOpen(false)}>×</button>
        </div>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto bg-[#F6F7FB] p-3">
        {!msgs.length && (
          <div className="space-y-2">
            <p className="text-sm text-sub">Ask about performance, diagnose problems, run what-ifs, or turn a decision into a task. Every answer is computed from the current data at the selected snapshot.</p>
            {SUGGEST.map((s) => <button key={s} onClick={() => send(s)} className="block w-full rounded-xl border border-[#E6E8F0] bg-white px-3 py-2 text-left text-sm hover:border-ink">{s}</button>)}
          </div>
        )}
        {msgs.map((m, i) => m.note ? (
          <div key={i} className="text-center text-[11px] font-semibold text-good">{m.text}</div>
        ) : (
          <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
            <div className={`max-w-[92%] rounded-2xl px-3 py-2 text-sm ${m.role === "user" ? "bg-brand text-white" : "border border-[#E6E8F0] bg-white"}`}>
              {m.role === "model" && m.trace && m.trace.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1">
                  {m.trace.map((t: any, j: number) => (
                    <span key={j} title={JSON.stringify(t.args)} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${t.ok ? "bg-lav text-[#3D5AFE]" : "bg-bad/10 text-bad"}`}>⚙ {t.name}</span>
                  ))}
                </div>
              )}
              <div className="prose-chat">{m.role === "model" ? md(m.text) : m.text}</div>
              {m.proposals?.map((p: any) => (
                <div key={p.id} className="mt-2 rounded-xl border border-good/30 bg-good/5 p-2">
                  <div className="text-xs font-bold text-good">Proposed action · needs your confirmation</div>
                  <div className="mt-0.5 text-sm">{p.summary}</div>
                  {p.payload?.description && <div className="mt-0.5 text-xs text-sub">{p.payload.description}</div>}
                  {p.payload?.reason && <div className="mt-0.5 text-xs text-sub">Reason: {p.payload.reason}</div>}
                  {done[p.id] ? <div className="mt-1.5 text-xs font-semibold text-sub">{done[p.id]}</div> : (
                    <div className="mt-1.5 flex gap-2"><button className="btn bg-good text-white" onClick={() => confirm(p)}>✓ Confirm</button><button className="btn-ghost" onClick={() => dismiss(p)}>Dismiss</button></div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        {busy && <div className="flex items-center gap-2 text-xs text-sub"><span className="h-2 w-2 animate-pulse rounded-full bg-brand" />Analysing live data…</div>}
        <div ref={end} />
      </div>
      <form className="flex gap-2 border-t border-[#E6E8F0] p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input className="inp flex-1" placeholder="Ask a question or request an action…" value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn-primary" disabled={busy || !input.trim()}>Send</button>
      </form>
    </aside>
  );
}
