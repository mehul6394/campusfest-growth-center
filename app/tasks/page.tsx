"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { Card, Spinner, api, CAMP_COLORS, Empty } from "@/components/ui";

const COLS = [
  { k: "todo", label: "To do", c: "#3D5AFE" }, { k: "in_progress", label: "In progress", c: "#F4A259" },
  { k: "blocked", label: "Blocked", c: "#D7263D" }, { k: "done", label: "Done", c: "#0E9F6E" },
];
const blank = { title: "", description: "", campaign_id: "", owner_name: "", due_date: "", priority: "medium", status: "todo" };

export default function Tasks() {
  const { version, bump, meta, openCopilot } = useApp();
  const [tasks, setTasks] = useState<any[] | null>(null);
  const [form, setForm] = useState<any>(blank);
  const [edit, setEdit] = useState<any>(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState({ owner: "", campaign: "" });
  const load = () => api("/api/tasks").then(setTasks).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [version]);

  async function create(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    try { await api("/api/tasks", { method: "POST", body: JSON.stringify(form) }); setForm(blank); load(); bump(); } catch (e: any) { setErr(e.message); }
  }
  async function patch(id: number, p: any) { try { await api(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify(p) }); load(); } catch (e: any) { setErr(e.message); } }
  async function del(id: number) { if (!confirm("Delete this task?")) return; await api(`/api/tasks/${id}`, { method: "DELETE" }); load(); }
  if (!tasks) return <Spinner />;
  const owners = Array.from(new Set(tasks.map((t) => t.owner_name).filter(Boolean)));
  const shown = tasks.filter((t) => (!filter.owner || t.owner_name === filter.owner) && (!filter.campaign || t.campaign_id === filter.campaign));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Tasks & execution</h1>
          <p className="text-sm text-sub">Owners, deadlines and action items. Tasks drafted by the copilot appear here once you confirm them.</p>
        </div>
        <button className="btn-ghost" onClick={() => openCopilot("Look at open tasks against current campaign performance. What is missing or mis-prioritised? Propose up to 2 tasks.")}>✦ Review with Copilot</button>
      </div>
      {err && <div className="card border-bad/30 p-3 text-sm text-bad">{err}</div>}

      <Card title="New task">
        <form onSubmit={create} className="grid gap-2 md:grid-cols-12">
          <input className="inp md:col-span-3" placeholder="Title *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input className="inp md:col-span-3" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <select className="inp md:col-span-2" value={form.campaign_id} onChange={(e) => { const c = meta?.campaigns?.find((x: any) => x.campaign_id === e.target.value); setForm({ ...form, campaign_id: e.target.value, owner_name: form.owner_name || c?.owner_name || "" }); }}>
            <option value="">No campaign</option>{meta?.campaigns?.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}
          </select>
          <input className="inp md:col-span-1" placeholder="Owner" value={form.owner_name} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} />
          <input type="date" className="inp md:col-span-1" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
          <select className="inp md:col-span-1" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}><option>high</option><option>medium</option><option>low</option></select>
          <button className="btn-primary md:col-span-1 justify-center">Add</button>
        </form>
      </Card>

      <div className="flex flex-wrap gap-2 text-sm">
        <select className="inp" value={filter.owner} onChange={(e) => setFilter({ ...filter, owner: e.target.value })}><option value="">All owners</option>{owners.map((o) => <option key={o}>{o}</option>)}</select>
        <select className="inp" value={filter.campaign} onChange={(e) => setFilter({ ...filter, campaign: e.target.value })}><option value="">All campaigns</option>{meta?.campaigns?.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLS.map((col) => {
          const list = shown.filter((t) => t.status === col.k);
          return (
            <div key={col.k} className="rounded-2xl bg-[#EEF0F6] p-3">
              <div className="mb-2 flex items-center justify-between"><div className="text-sm font-bold"><span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: col.c }} />{col.label}</div><span className="text-xs text-sub">{list.length}</span></div>
              <div className="space-y-2">
                {!list.length && <Empty>Nothing here</Empty>}
                {list.map((t) => edit?.id === t.id ? (
                  <div key={t.id} className="card space-y-1.5 p-3">
                    <input className="inp w-full" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
                    <textarea className="inp w-full" rows={2} value={edit.description || ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
                    <div className="flex gap-1.5"><input className="inp w-1/2" value={edit.owner_name || ""} onChange={(e) => setEdit({ ...edit, owner_name: e.target.value })} /><input type="date" className="inp w-1/2" value={edit.due_date || ""} onChange={(e) => setEdit({ ...edit, due_date: e.target.value })} /></div>
                    <div className="flex gap-1.5"><button className="btn-primary" onClick={async () => { await patch(t.id, { title: edit.title, description: edit.description, owner_name: edit.owner_name, due_date: edit.due_date }); setEdit(null); }}>Save</button><button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button></div>
                  </div>
                ) : (
                  <div key={t.id} className="card p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold leading-snug">{t.title}</div>
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${t.priority === "high" ? "bg-bad/10 text-bad" : t.priority === "low" ? "bg-lav text-sub" : "bg-warn/20 text-[#9a5a0b]"}`}>{t.priority}</span>
                    </div>
                    {t.description && <div className="mt-1 text-xs text-sub">{t.description}</div>}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                      {t.campaign_id && <span className="rounded-full px-2 py-0.5 font-semibold text-white" style={{ background: CAMP_COLORS[t.campaign_id] }}>{t.campaign_name}</span>}
                      {t.owner_name && <span className="rounded-full bg-lav px-2 py-0.5 font-semibold">{t.owner_name}</span>}
                      {t.due_date && <span className={`rounded-full px-2 py-0.5 font-semibold ${t.status !== "done" && t.due_date < today ? "bg-bad/10 text-bad" : "bg-[#F6F7FB] text-sub"}`}>due {t.due_date}</span>}
                      {t.source === "copilot" && <span className="rounded-full bg-brand/10 px-2 py-0.5 font-semibold text-brand">✦ copilot</span>}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <select className="inp py-1 text-xs" value={t.status} onChange={(e) => patch(t.id, { status: e.target.value })}>{COLS.map((c) => <option key={c.k} value={c.k}>{c.label}</option>)}</select>
                      <button className="text-xs font-semibold text-[#3D5AFE]" onClick={() => setEdit(t)}>Edit</button>
                      <button className="text-xs font-semibold text-bad" onClick={() => del(t.id)}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
