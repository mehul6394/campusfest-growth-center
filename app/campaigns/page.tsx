"use client";
import { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid } from "recharts";
import { useApp } from "@/components/AppContext";
import { Card, Kpi, Flag, Spinner, inr, num, pct, api, CAMP_COLORS } from "@/components/ui";

export default function Campaigns() {
  const { version, bump, openCopilot, meta } = useApp();
  const [data, setData] = useState<any>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [draft, setDraft] = useState<Record<string, any>>({});
  const load = () => api("/api/plan").then((d) => { setData(d); setDraft({}); });
  useEffect(() => { load(); }, [version]);

  async function save(campaign_id: string, patch: any) {
    setSaving(campaign_id); setMsg("");
    try { const d = await api("/api/plan", { method: "PATCH", body: JSON.stringify({ campaign_id, ...patch }) }); setData(d); setDraft((x) => { const y = { ...x }; delete y[campaign_id]; return y; }); setMsg(`Saved ${campaign_id}; forecast recalculated.`); bump(); }
    catch (e: any) { setMsg("⚠️ " + e.message); } finally { setSaving(null); }
  }
  if (!data) return <Spinner />;
  const f = data.forecast; const T = f.totals;
  const lineOf = (id: string) => f.lines.find((l: any) => l.campaign_id === id) || {};
  const chart = f.lines.map((l: any) => ({ name: ({ C01: "Ambassadors", C02: "Paid Social", C03: "Creators", C04: "College Partn.", C05: "Referrals", C06: "Organic", C07: "Community" } as any)[l.campaign_id] || l.campaign_name, "2025 spend": l.baseline_2025?.spend ?? 0, "2026 budget": l.budget_inr, "2025 visitors": l.baseline_2025?.visitors ?? 0, "2026 visitors": l.visitors }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Campaigns & 2026 plan</h1>
          <p className="text-sm text-sub">Edit budgets, owners, status and decisions. Every change is saved to the database and re-runs the forecast. Rates come from the 2025 data [D]; multipliers are assumptions [A], editable on Data & Assumptions.</p>
        </div>
        <button className="btn-ghost" onClick={() => openCopilot("Review the saved 2026 plan. Which budget moves would add the most verified visitors? Quantify with a what-if and propose plan changes.")}>✦ Optimise with Copilot</button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Base visitors 2026" value={num(T.base_visitors)} sub={`${T.growth_vs_2025 >= 0 ? "+" : ""}${pct(T.growth_vs_2025)} vs ${num(T.actual_2025_visitors)} in 2025`} tone="good" />
        <Kpi label="Stretch visitors" value={num(T.stretch_visitors)} sub={`+${num(f.stretch_components.sponsor_funded_reach)} sponsor · +${num(f.stretch_components.club_bulk_passes)} clubs · +${num(f.stretch_components.extra_show_lift)} lift`} tone="warn" />
        <Kpi label="Registrations" value={num(T.registrations)} sub={`${num(T.identified)} identified needed`} />
        <Kpi label="Registered visitors" value={num(T.registered_visitors)} sub={`+${f.assumptions.walk_ins} walk-ins +${f.assumptions.waitlist_saves} waitlist saves [A]`} />
        <Kpi label="Total budget" value={inr(T.total_budget)} sub={`media ${inr(T.media_budget)} + engine ${inr(f.assumptions.show_up_engine_budget)}`} tone={T.total_budget > 300000 ? "bad" : "ink"} />
        <Kpi label="Cost per visitor" value={inr(T.cost_per_visitor)} sub="total budget ÷ base visitors" />
      </div>

      <Card title="2026 plan by campaign" right={<span className="text-xs font-semibold text-good">{msg}</span>}>
        <div className="overflow-x-auto">
          <table className="tbl w-full">
            <thead><tr>
              <th>Campaign</th><th>Owner</th><th className="text-right">2025 spend</th><th className="text-right">2025 ₹/identified</th><th className="text-right">2025 show %</th>
              <th>2026 budget (₹)</th><th>Status</th><th>Decision</th><th className="text-right">Identified</th><th className="text-right">Registrations</th><th className="text-right">Visitors</th><th className="text-right">₹/visitor</th><th>Notes</th><th></th>
            </tr></thead>
            <tbody>
              {data.plan.map((p: any) => {
                const l = lineOf(p.campaign_id); const dr = draft[p.campaign_id] || {}; const val = (k: string) => (dr[k] !== undefined ? dr[k] : p[k]);
                const set = (k: string, v: any) => setDraft((x) => ({ ...x, [p.campaign_id]: { ...(x[p.campaign_id] || {}), [k]: v } }));
                const dirty = Object.keys(dr).length > 0;
                return (
                  <tr key={p.campaign_id} className={dirty ? "bg-[#FFF9F0]" : ""}>
                    <td className="font-semibold"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: CAMP_COLORS[p.campaign_id] }} />{p.campaign_name}</td>
                    <td><input className="inp w-32" value={val("owner_name") || ""} onChange={(e) => set("owner_name", e.target.value)} /></td>
                    <td className="text-right">{inr(l.baseline_2025?.spend)}</td>
                    <td className="text-right">{inr(l.baseline_2025?.cost_per_identified)}</td>
                    <td className="text-right">{pct(l.baseline_2025?.show_rate)}</td>
                    <td><input type="number" min={0} step={1000} className="inp w-28 text-right" value={val("budget_inr")} onChange={(e) => set("budget_inr", e.target.value)} /></td>
                    <td><select className="inp" value={val("status")} onChange={(e) => set("status", e.target.value)}><option value="active">active</option><option value="paused">paused</option></select></td>
                    <td><select className="inp" value={val("decision")} onChange={(e) => set("decision", e.target.value)}><option value="scale">▲ scale</option><option value="change">◆ change</option><option value="stop">■ stop</option></select></td>
                    <td className="text-right">{num(l.identified)}</td><td className="text-right">{num(l.registrations)}</td>
                    <td className="text-right font-bold">{num(l.visitors)}</td><td className="text-right">{inr(l.cost_per_visitor)}</td>
                    <td><input className="inp w-64" value={val("notes") || ""} onChange={(e) => set("notes", e.target.value)} /></td>
                    <td>{dirty && <button className="btn-primary" disabled={saving === p.campaign_id} onClick={() => save(p.campaign_id, dr)}>{saving === p.campaign_id ? "Saving…" : "Save"}</button>}</td>
                  </tr>
                );
              })}
              <tr className="bg-[#F3F4FA] font-bold">
                <td colSpan={5}>Total (media)</td><td className="px-3 text-right">{inr(T.media_budget)}</td><td colSpan={2}></td>
                <td className="text-right">{num(T.identified)}</td><td className="text-right">{num(T.registrations)}</td><td className="text-right">{num(T.registered_visitors)}</td><td colSpan={3}></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-sub">
          Method: {f.assumptions.method} Current inputs: marginal cost ×{f.assumptions.marginal_cost_multiplier}, show-up lift +{pct(f.assumptions.show_up_lift)}.
          Paused campaigns forecast zero. Paid Social uses a retargeting assumption (cheaper leads, 62% show) set in its plan row [A].
        </p>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Budget: 2025 actual vs 2026 plan (₹)">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chart} margin={{ left: 0, right: 10 }}>
              <CartesianGrid stroke="#EEF0F6" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#4B5268" }} interval={0} />
              <YAxis tick={{ fontSize: 11, fill: "#4B5268" }} tickFormatter={(v) => `${v / 1000}k`} />
              <Tooltip formatter={(v: any) => inr(v)} /><Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="2025 spend" fill="#C3C7D6" radius={[4, 4, 0, 0]} /><Bar dataKey="2026 budget" fill="#1D2340" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Verified visitors: 2025 actual vs 2026 forecast">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chart} margin={{ left: -10, right: 10 }}>
              <CartesianGrid stroke="#EEF0F6" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#4B5268" }} interval={0} />
              <YAxis tick={{ fontSize: 11, fill: "#4B5268" }} />
              <Tooltip formatter={(v: any) => num(v)} /><Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="2025 visitors" fill="#C3C7D6" radius={[4, 4, 0, 0]} /><Bar dataKey="2026 visitors" fill="#0E9F6E" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card title="Campaign briefs (from the dataset)">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {meta?.campaigns?.map((c: any) => (
            <div key={c.campaign_id} className="rounded-xl border border-[#E6E8F0] p-3">
              <div className="flex items-center justify-between"><div className="font-bold">{c.campaign_name}</div><span className="text-[11px] text-sub">{c.campaign_id}</span></div>
              <div className="mt-1 text-xs text-sub"><b>Audience:</b> {c.target_audience}</div>
              <div className="mt-1 text-xs text-sub"><b>Objective:</b> {c.objective}</div>
              <div className="mt-1 text-xs text-sub"><b>2025 owner:</b> {c.owner_name}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
