"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { Card, Spinner, api, inr, num } from "@/components/ui";

const TABS = ["Marketing spend", "Registrations", "Check-ins", "Assumptions & thresholds", "Import / reset", "Change log"];
const SETTING_LABELS: Record<string, [string, string]> = {
  marginal_cost_multiplier: ["Marginal cost multiplier", "Cost per lead on spend above the 2025 level ×"],
  show_up_lift: ["Show-up engine lift", "Added to each campaign's show rate (0.04 = +4 pts)"],
  walk_ins: ["Walk-ins (2026)", "Visitors with no registration"],
  waitlist_saves: ["Waitlist saves", "Waitlisted people converted by auto-promotion"],
  show_up_engine_budget: ["Show-up engine budget (₹)", "Counted in total budget"],
  assumed_show_rate: ["Assumed show rate (in-season)", "Used to project visitors before the event"],
  threshold_scale_cpv: ["Scale if ₹/visitor ≤", "Flag threshold"],
  threshold_stop_cpv: ["Stop if ₹/visitor >", "Flag threshold"],
  threshold_scale_show: ["Scale also needs show rate ≥", "0.78 = 78%"],
  threshold_optout_rate: ["Opt-out guardrail", "Share of identified people; 2× this = stop"],
  sponsor_funded_budget: ["Sponsor-funded reach (₹)", "Stretch only; priced at ₹337/visitor (2025 creators)"],
  club_bulk_add: ["Club bulk passes (visitors)", "Stretch only"],
  stretch_extra_lift: ["Extra show lift (stretch)", "Additional points on registrations"],
};

export default function DataPage() {
  const [tab, setTab] = useState(0);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Data & assumptions</h1>
        <p className="text-sm text-sub">Change the underlying records or model inputs. Every edit is saved, logged, and immediately flows into the dashboard, flags, forecast and copilot answers.</p>
      </div>
      <div className="flex flex-wrap gap-1">
        {TABS.map((t, i) => <button key={t} onClick={() => setTab(i)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${tab === i ? "bg-ink text-white" : "bg-white text-sub border border-[#E6E8F0] hover:bg-lav"}`}>{t}</button>)}
      </div>
      {tab === 0 && <Marketing />}{tab === 1 && <Registrations />}{tab === 2 && <Checkins />}{tab === 3 && <Settings />}{tab === 4 && <ImportReset />}{tab === 5 && <Log />}
    </div>
  );
}

function useMsg() { const [m, setM] = useState(""); return { m, ok: (s: string) => setM("✓ " + s), err: (s: string) => setM("⚠️ " + s), clear: () => setM("") }; }

function Marketing() {
  const { meta, bump } = useApp();
  const [camp, setCamp] = useState("C02"); const [only, setOnly] = useState(true);
  const [rows, setRows] = useState<any[] | null>(null); const [edits, setEdits] = useState<Record<string, any>>({});
  const [nw, setNw] = useState<any>({ campaign_id: "C02", activity_date: "2025-04-05", marketing_spend_inr: 5000, impressions: 0, clicks: 0, landing_page_sessions: 0 });
  const msg = useMsg();
  const load = () => api(`/api/data/marketing?campaign_id=${camp}&only_spend=${only}`).then(setRows);
  useEffect(() => { load(); }, [camp, only]);
  async function save(id: string) {
    try { await api("/api/data/marketing", { method: "PATCH", body: JSON.stringify({ activity_id: id, ...edits[id] }) }); msg.ok(`Updated ${id}`); setEdits((e) => { const x = { ...e }; delete x[id]; return x; }); load(); bump(); } catch (e: any) { msg.err(e.message); }
  }
  async function add() { try { const r = await api("/api/data/marketing", { method: "POST", body: JSON.stringify(nw) }); msg.ok(`Added ${r.activity_id}`); load(); bump(); } catch (e: any) { msg.err(e.message); } }
  return (
    <div className="space-y-4">
      <Card title="Add a daily marketing record" right={<span className="text-xs font-semibold text-good">{msg.m}</span>}>
        <div className="flex flex-wrap items-end gap-2 text-sm">
          <Field l="Campaign"><select className="inp" value={nw.campaign_id} onChange={(e) => setNw({ ...nw, campaign_id: e.target.value })}>{meta?.campaigns?.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></Field>
          <Field l="Date"><input type="date" className="inp" value={nw.activity_date} onChange={(e) => setNw({ ...nw, activity_date: e.target.value })} /></Field>
          {["marketing_spend_inr", "impressions", "clicks", "landing_page_sessions"].map((k) => <Field key={k} l={k.replace(/_/g, " ").replace(" inr", " ₹")}><input type="number" className="inp w-28" value={nw[k]} onChange={(e) => setNw({ ...nw, [k]: e.target.value })} /></Field>)}
          <button className="btn-primary" onClick={add}>Add record</button>
        </div>
        <p className="mt-2 text-xs text-sub">Negative spend = vendor credit (net ledger). Sessions/clicks are anonymous counts and never become people.</p>
      </Card>
      <Card title="Edit existing records (deduplicated view)" right={
        <div className="flex items-center gap-2 text-sm">
          <select className="inp" value={camp} onChange={(e) => setCamp(e.target.value)}>{meta?.campaigns?.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select>
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />only rows with spend</label>
        </div>}>
        {!rows ? <Spinner /> : (
          <div className="max-h-[480px] overflow-auto"><table className="tbl w-full">
            <thead><tr><th>Activity ID</th><th>Date</th><th>Platform</th><th>Spend ₹</th><th>Impressions</th><th>Clicks</th><th>Sessions</th><th></th></tr></thead>
            <tbody>{rows.map((r) => { const e = edits[r.activity_id] || {}; const v = (k: string) => e[k] ?? r[k]; const set = (k: string, x: any) => setEdits((s) => ({ ...s, [r.activity_id]: { ...(s[r.activity_id] || {}), [k]: x } }));
              return <tr key={r.activity_id} className={Object.keys(e).length ? "bg-[#FFF9F0]" : ""}>
                <td className="font-mono text-xs">{r.activity_id}</td><td>{r.activity_date}</td><td className="text-xs text-sub">{r.platform}</td>
                {["marketing_spend_inr", "impressions", "clicks", "landing_page_sessions"].map((k) => <td key={k}><input type="number" className="inp w-24 py-1" value={v(k)} onChange={(ev) => set(k, ev.target.value)} /></td>)}
                <td>{Object.keys(e).length > 0 && <button className="btn-primary" onClick={() => save(r.activity_id)}>Save</button>}</td>
              </tr>; })}</tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}

function Registrations() {
  const { meta, bump } = useApp();
  const [s, setS] = useState(""); const [rows, setRows] = useState<any[] | null>(null);
  const [st, setSt] = useState<Record<string, any>>({});
  const [nw, setNw] = useState<any>({ person_name: "", campaign_id: "C05", registered_at: "2025-04-05 12:00", status: "confirmed" });
  const msg = useMsg();
  const load = () => api(`/api/data/registrations?search=${encodeURIComponent(s)}`).then(setRows);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [s]);
  async function change(r: any) {
    const x = st[r.registration_id]; if (!x?.status) return;
    try { await api("/api/data/registrations", { method: "POST", body: JSON.stringify({ action: "status", registration_id: r.registration_id, status: x.status, effective_at: x.at || "2025-04-10 12:00" }) }); msg.ok(`${r.registration_id} → ${x.status}`); load(); bump(); } catch (e: any) { msg.err(e.message); }
  }
  async function add() { try { const r = await api("/api/data/registrations", { method: "POST", body: JSON.stringify({ action: "new", ...nw }) }); msg.ok(`Created ${r.registration_id} for ${r.person_id}`); setNw({ ...nw, person_name: "" }); load(); bump(); } catch (e: any) { msg.err(e.message); } }
  return (
    <div className="space-y-4">
      <Card title="Add a registration (new external person)" right={<span className="text-xs font-semibold text-good">{msg.m}</span>}>
        <div className="flex flex-wrap items-end gap-2">
          <Field l="Name"><input className="inp" value={nw.person_name} onChange={(e) => setNw({ ...nw, person_name: e.target.value })} /></Field>
          <Field l="Campaign"><select className="inp" value={nw.campaign_id} onChange={(e) => setNw({ ...nw, campaign_id: e.target.value })}>{meta?.campaigns?.map((c: any) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></Field>
          <Field l="Registered at (IST)"><input className="inp w-40" value={nw.registered_at} onChange={(e) => setNw({ ...nw, registered_at: e.target.value })} /></Field>
          <Field l="Status"><select className="inp" value={nw.status} onChange={(e) => setNw({ ...nw, status: e.target.value })}>{["interested", "confirmed", "cancelled", "waitlisted"].map((x) => <option key={x}>{x}</option>)}</select></Field>
          <button className="btn-primary" onClick={add}>Add</button>
        </div>
      </Card>
      <Card title="Change a registration status (adds a new history version)" right={<input className="inp w-72" placeholder="Search name, R-id, E-id or status…" value={s} onChange={(e) => setS(e.target.value)} />}>
        {!rows ? <Spinner /> : (
          <div className="max-h-[480px] overflow-auto"><table className="tbl w-full">
            <thead><tr><th>Registration</th><th>Person</th><th>Campaign</th><th>Registered</th><th>Latest status</th><th>Attended</th><th>New status</th><th>Effective at (IST)</th><th></th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.registration_id}>
              <td className="font-mono text-xs">{r.registration_id}</td><td>{r.person_name} <span className="text-[11px] text-sub">{r.person_id}</span></td><td>{r.campaign_id}</td>
              <td className="text-xs">{String(r.registered_at).slice(0, 16)}</td><td className="font-semibold">{r.status}</td><td>{r.attended ? "✓" : "—"}</td>
              <td><select className="inp py-1" value={st[r.registration_id]?.status || ""} onChange={(e) => setSt({ ...st, [r.registration_id]: { ...st[r.registration_id], status: e.target.value } })}><option value="">—</option>{["interested", "confirmed", "cancelled", "waitlisted"].map((x) => <option key={x}>{x}</option>)}</select></td>
              <td><input className="inp w-36 py-1" placeholder="2025-04-10 12:00" value={st[r.registration_id]?.at || ""} onChange={(e) => setSt({ ...st, [r.registration_id]: { ...st[r.registration_id], at: e.target.value } })} /></td>
              <td>{st[r.registration_id]?.status && <button className="btn-primary" onClick={() => change(r)}>Apply</button>}</td>
            </tr>)}</tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}

function Checkins() {
  const { bump } = useApp();
  const [rows, setRows] = useState<any[] | null>(null);
  const [nw, setNw] = useState<any>({ person_id: "", occurred_at: "2025-04-12 14:00", result: "admitted", verification: "verified", source: "scanner" });
  const msg = useMsg();
  const load = () => api("/api/data/checkins").then(setRows);
  useEffect(() => { load(); }, []);
  async function add() { try { const r = await api("/api/data/checkins", { method: "POST", body: JSON.stringify(nw) }); msg.ok(`Added ${r.event_id} · ${r.counted ? "counts as a verified visitor" : "NOT counted (needs external + admitted + verified)"}`); load(); bump(); } catch (e: any) { msg.err(e.message); } }
  return (
    <div className="space-y-4">
      <Card title="Record a check-in" right={<span className="text-xs font-semibold text-good">{msg.m}</span>}>
        <div className="flex flex-wrap items-end gap-2">
          <Field l="Person ID (e.g. E0001)"><input className="inp" value={nw.person_id} onChange={(e) => setNw({ ...nw, person_id: e.target.value })} /></Field>
          <Field l="Occurred at (IST)"><input className="inp w-40" value={nw.occurred_at} onChange={(e) => setNw({ ...nw, occurred_at: e.target.value })} /></Field>
          <Field l="Result"><select className="inp" value={nw.result} onChange={(e) => setNw({ ...nw, result: e.target.value })}>{["admitted", "denied", "pending"].map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field l="Verification"><select className="inp" value={nw.verification} onChange={(e) => setNw({ ...nw, verification: e.target.value })}>{["verified", "unverified"].map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field l="Source"><select className="inp" value={nw.source} onChange={(e) => setNw({ ...nw, source: e.target.value })}>{["scanner", "manual"].map((x) => <option key={x}>{x}</option>)}</select></Field>
          <button className="btn-primary" onClick={add}>Add</button>
        </div>
      </Card>
      <Card title="Latest check-ins">
        {!rows ? <Spinner /> : <div className="max-h-[420px] overflow-auto"><table className="tbl w-full">
          <thead><tr><th>Event</th><th>Person</th><th>Type</th><th>At</th><th>Result</th><th>Verification</th><th>Source</th><th>Counts?</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.event_id}><td className="font-mono text-xs">{r.event_id}</td><td>{r.person_name} <span className="text-[11px] text-sub">{r.person_id}</span></td><td>{r.person_type}</td><td className="text-xs">{String(r.occurred_at).slice(0, 16)}</td><td>{r.result}</td><td>{r.verification}</td><td>{r.source}</td><td>{r.person_type === "external" && r.result === "admitted" && r.verification === "verified" ? "✓" : "—"}</td></tr>)}</tbody>
        </table></div>}
      </Card>
    </div>
  );
}

function Settings() {
  const { bump } = useApp();
  const [s, setS] = useState<any>(null); const [d, setD] = useState<any>({}); const msg = useMsg();
  useEffect(() => { api("/api/settings").then(setS); }, []);
  async function save() { try { const r = await api("/api/settings", { method: "PATCH", body: JSON.stringify(d) }); setS(r); setD({}); msg.ok("Saved; forecast and flags recalculated."); bump(); } catch (e: any) { msg.err(e.message); } }
  if (!s) return <Spinner />;
  return (
    <Card title="Model assumptions [A] and decision thresholds" right={<div className="flex items-center gap-3"><span className="text-xs font-semibold text-good">{msg.m}</span><button className="btn-primary" disabled={!Object.keys(d).length} onClick={save}>Save changes</button></div>}>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Object.keys(SETTING_LABELS).filter((k) => k in s).map((k) => (
          <div key={k} className="rounded-xl border border-[#E6E8F0] p-3">
            <div className="text-sm font-semibold">{SETTING_LABELS[k][0]}</div>
            <div className="text-xs text-sub">{SETTING_LABELS[k][1]}</div>
            <input type="number" step="any" className="inp mt-2 w-full" value={d[k] ?? s[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} />
          </div>
        ))}
      </div>
    </Card>
  );
}

function ImportReset() {
  const { bump } = useApp(); const msg = useMsg(); const [busy, setBusy] = useState(false);
  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); msg.clear();
    try { const fd = new FormData(e.currentTarget); const r = await api("/api/admin/import", { method: "POST", body: fd }); msg.ok(`Imported: ${num(r.imported.people)} people, ${num(r.imported.registrations)} registrations, ${num(r.imported.checkins)} check-ins`); bump(); } catch (er: any) { msg.err(er.message); } finally { setBusy(false); }
  }
  async function reset(resetApp: boolean) {
    if (!confirm(resetApp ? "Reset data AND clear plan/tasks/settings?" : "Restore the original RISA dataset? Your plan and tasks are kept.")) return;
    setBusy(true); try { await api("/api/admin/reset", { method: "POST", body: JSON.stringify({ resetApp }) }); msg.ok("Original dataset restored"); bump(); } catch (e: any) { msg.err(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title="Import a workbook" right={<span className="text-xs font-semibold text-good">{msg.m}</span>}>
        <p className="mb-3 text-sm text-sub">Upload an .xlsx with the same sheet names as the RISA attendee workbook (Event, Targets, Campaigns, Daily Marketing, People, Interest and Engagement, Registrations, Registration History, Check-ins). It replaces the source data; cleaning rules are re-applied automatically.</p>
        <form onSubmit={upload} className="space-y-2">
          <input name="file" type="file" accept=".xlsx" className="block text-sm" required />
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="resetApp" value="true" />Also reset plan, tasks and assumptions</label>
          <button className="btn-primary" disabled={busy}>{busy ? "Importing…" : "Import"}</button>
        </form>
      </Card>
      <Card title="Restore the original dataset">
        <p className="mb-3 text-sm text-sub">Re-imports the original RISA workbook bundled with the app (keeps your plan and tasks unless you choose a full reset).</p>
        <div className="flex gap-2"><button className="btn-ghost" disabled={busy} onClick={() => reset(false)}>Restore data</button><button className="btn bg-bad text-white" disabled={busy} onClick={() => reset(true)}>Full reset</button></div>
      </Card>
    </div>
  );
}

function Log() {
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => { api("/api/log").then(setRows); }, []);
  if (!rows) return <Spinner />;
  return (
    <Card title="Change log (last 100)">
      <div className="max-h-[560px] overflow-auto"><table className="tbl w-full">
        <thead><tr><th>When</th><th>Actor</th><th>Entity</th><th>ID</th><th>Action</th><th>Detail</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td className="text-xs">{String(r.at).slice(0, 19)}</td><td>{r.actor}</td><td>{r.entity}</td><td className="font-mono text-xs">{r.entity_id}</td><td>{r.action}</td><td className="max-w-[520px] truncate text-xs text-sub" title={r.detail}>{r.detail}</td></tr>)}</tbody>
      </table></div>
    </Card>
  );
}

function Field({ l, children }: { l: string; children: React.ReactNode }) { return <label className="flex flex-col gap-1 text-[11px] font-semibold text-sub">{l}{children}</label>; }
