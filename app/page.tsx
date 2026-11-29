"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LabelList, ComposedChart, Line, ReferenceLine, CartesianGrid } from "recharts";
import { useApp } from "@/components/AppContext";
import { Card, Kpi, Flag, Spinner, inr, num, pct, api, CAMP_COLORS } from "@/components/ui";

export default function Dashboard() {
  const { date, version, openCopilot } = useApp();
  const [d, setD] = useState<any>(null);
  const [f, setF] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!date) return;
    setErr("");
    api(`/api/dashboard?date=${date}`).then(setD).catch((e) => setErr(e.message));
    api("/api/plan").then((p) => setF(p.forecast)).catch(() => {});
  }, [date, version]);
  if (err) return <div className="card p-6 text-bad">{err}</div>;
  if (!d) return <Spinner />;
  const o = d.overview, c = o.counts, t = o.targets;
  const funnel = [
    { stage: "Landing sessions", value: c.sessions, note: "anonymous counts, not people" },
    { stage: "Identified people", value: c.identified },
    { stage: "Registrations", value: c.registrations },
    { stage: "Confirmed (latest)", value: c.confirmed },
    { stage: "Verified visitors", value: c.visitors },
  ];
  const weeklyNeed = o.pacing.requiredRunRate ? o.pacing.requiredRunRate * 7 : null;
  const camps = d.campaigns as any[];
  const key = o.preEvent ? "cost_per_registration" : "cost_per_visitor";
  const tone = (a: number) => (a >= 1 ? "good" : a >= 0.9 ? "warn" : "bad");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Performance as of {new Date(date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</h1>
          <p className="text-sm text-sub">
            Targets in force: <b>{t.version}</b> · {o.preEvent ? <>{o.daysToEvent} days to the event ({o.eventDate})</> : <>Event finished ({o.eventDate})</>} ·
            Dedupe, external-only, latest status and admitted+verified rules applied ({num(c.excluded_checkins)} check-ins excluded as denied, pending or unverified)
          </p>
        </div>
        <button className="btn-ghost" onClick={() => openCopilot("Give me a diagnosis of performance at this snapshot: bottleneck, best and worst campaigns, and the top 3 actions.")}>✦ Diagnose with Copilot</button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Identified people" value={num(c.identified)} sub={`${pct(o.attainment.identified)} of ${num(t.identified)} goal`} progress={o.attainment.identified} tone={tone(o.attainment.identified)} />
        <Kpi label="Registrations" value={num(c.registrations)} sub={`${pct(o.attainment.registrations)} of ${num(t.registrations)} goal`} progress={o.attainment.registrations} tone={tone(o.attainment.registrations)} />
        <Kpi label={o.preEvent ? "Projected visitors" : "Verified visitors"} value={num(o.preEvent ? o.pacing.projectedVisitors : c.visitors)}
          sub={o.preEvent ? `projection vs ${num(t.visitors)} goal [A]` : `${pct(o.attainment.visitors)} of ${num(t.visitors)} goal`}
          progress={(o.preEvent ? o.pacing.projectedVisitors : c.visitors) / t.visitors} tone={tone((o.preEvent ? o.pacing.projectedVisitors : c.visitors) / t.visitors)} hint={o.pacing.projectionBasis} />
        <Kpi label="Spend vs budget" value={inr(c.spend)} sub={`${pct(o.attainment.budget_used)} of ${inr(t.budget)}`} progress={o.attainment.budget_used} tone={o.attainment.budget_used > 1 ? "bad" : "ink"} />
        <Kpi label={o.preEvent ? "Cost / registration" : "Cost / verified visitor"} value={inr(o.preEvent ? o.rates.cost_per_registration : o.rates.cost_per_visitor)} sub="net marketing spend ÷ outcome" />
        {o.preEvent ? (
          <Kpi label="Registration pace (14-day)" value={`${o.pacing.runRate14}/day`} sub={`needs ${o.pacing.requiredRunRate}/day · ${o.pacing.onTrack ? "on track" : "behind (<85%)"}`} tone={o.pacing.onTrack ? "good" : "bad"} progress={o.pacing.requiredRunRate ? o.pacing.runRate14 / o.pacing.requiredRunRate : 1} />
        ) : (
          <Kpi label="Registered → attended" value={pct(o.rates.registered_to_attended)} sub={`${num(o.rates.confirmed_no_shows)} confirmed no-shows`} tone="bad" />
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card title="Growth funnel" className="xl:col-span-3" right={<span className="text-[11px] text-sub">Session → identified {pct(o.rates.session_to_identified, 1)} · identified → registered {pct(o.rates.identified_to_registered)} · registered → attended {pct(o.rates.registered_to_attended)}</span>}>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={funnel} layout="vertical" margin={{ left: 10, right: 60 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="stage" width={130} tick={{ fontSize: 12, fill: "#4B5268" }} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v: any) => num(v)} />
              <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={26}>
                {funnel.map((_, i) => <Cell key={i} fill={["#C3C9E8", "#3D5AFE", "#5468F0", "#6B7BE6", "#0E9F6E"][i]} />)}
                <LabelList dataKey="value" position="right" formatter={(v: any) => num(v)} style={{ fontSize: 12, fontWeight: 700, fill: "#1D2340" }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
            {[["Confirmed", c.confirmed, "#0E9F6E"], ["Interested", c.interested, "#3D5AFE"], ["Cancelled", c.cancelled, "#D7263D"], ["Waitlisted", c.waitlisted, "#F4A259"], ["Walk-in visitors", c.visitors - c.registered_visitors, "#8E94A8"]].map(([l, v, col]: any) => (
              <div key={l} className="rounded-lg bg-[#F6F7FB] px-2 py-1.5"><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: col }} />{l}: <b>{num(v)}</b></div>
            ))}
          </div>
        </Card>
        <Card title="Diagnosis" className="xl:col-span-2" right={<span className="text-[11px] text-sub">auto-computed rules</span>}>
          <ul className="space-y-2">
            {d.insights.map((i: any, k: number) => (
              <li key={k} className="flex gap-2">
                <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${i.severity === "high" ? "bg-bad" : i.severity === "good" ? "bg-good" : "bg-warn"}`} />
                <div><div className="text-sm font-semibold">{i.title}</div><div className="text-xs text-sub">{i.detail}</div></div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title="Campaign performance & decisions" right={<span className="text-[11px] text-sub">{o.preEvent ? `Pre-event: show rates are unknown, so flags compare ₹/registration with the blended ₹${d.blendedCostPerRegistration ?? "—"} (≤0.8× scale, >1.5× stop)` : "Flags use ₹/visitor, show-rate and opt-out thresholds from Data & Assumptions"}</span>}>
        <div className="overflow-x-auto">
          <table className="tbl w-full">
            <thead><tr>
              <th>Campaign</th><th>Owner</th><th className="text-right">Spend</th><th className="text-right">Identified</th><th className="text-right">Registrations</th>
              <th className="text-right">Visitors</th><th className="text-right">Show %</th><th className="text-right">₹/identified</th><th className="text-right">₹/registration</th><th className="text-right">₹/visitor</th>
              <th className="text-right">Opt-outs</th><th>Flag</th><th></th>
            </tr></thead>
            <tbody>
              {camps.map((r) => (
                <tr key={r.campaign_id} className="hover:bg-[#FAFBFE]">
                  <td className="font-semibold"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: CAMP_COLORS[r.campaign_id] }} />{r.campaign_name}</td>
                  <td className="text-sub">{r.owner_name}</td>
                  <td className="text-right">{inr(r.spend)}</td><td className="text-right">{num(r.identified)}</td><td className="text-right">{num(r.registrations)}</td>
                  <td className="text-right font-semibold">{num(r.visitors)}</td><td className="text-right">{pct(r.show_rate)}</td>
                  <td className="text-right">{inr(r.cost_per_identified)}</td><td className="text-right">{inr(r.cost_per_registration)}</td><td className="text-right font-semibold">{inr(r.cost_per_visitor)}</td>
                  <td className="text-right">{num(r.opted_out)} <span className="text-[11px] text-sub">({pct(r.optout_rate, 1)})</span></td>
                  <td title={r.flag_reason}><Flag flag={r.flag} /></td>
                  <td><button className="text-xs font-semibold text-[#3D5AFE] hover:underline" onClick={() => openCopilot(`Analyse ${r.campaign_name} (${r.campaign_id}) at this snapshot: is it working, why, and what should we do? Propose a task if action is needed.`)}>Ask ✦</button></td>
                </tr>
              ))}
              <tr><td className="text-sub" colSpan={5}>Walk-ins / no campaign</td><td className="text-right font-semibold">{num(d.unattributedVisitors)}</td><td colSpan={7} className="text-[11px] text-sub">No registration and no first campaign; kept in totals, excluded from campaign cost</td></tr>
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Weekly registrations vs required pace">
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={d.trends.registrations} margin={{ left: -10, right: 10 }}>
              <CartesianGrid stroke="#EEF0F6" vertical={false} />
              <XAxis dataKey="period" tick={{ fontSize: 11, fill: "#4B5268" }} tickFormatter={(v) => v.slice(5)} />
              <YAxis tick={{ fontSize: 11, fill: "#4B5268" }} />
              <Tooltip formatter={(v: any, n: any) => [num(v), n === "value" ? "Registrations" : n]} labelFormatter={(l) => "Week of " + l} />
              <Bar dataKey="value" fill="#3D5AFE" radius={[4, 4, 0, 0]} />
              <Line dataKey="value" stroke="#1D2340" dot={false} strokeWidth={1.5} />
              {weeklyNeed && <ReferenceLine y={weeklyNeed} stroke="#D7263D" strokeDasharray="5 4" label={{ value: `needed ${Math.round(weeklyNeed)}/wk`, fill: "#D7263D", fontSize: 11, position: "insideTopRight" }} />}
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
        <Card title={o.preEvent ? "Cost per registration by campaign" : "Cost per verified visitor by campaign"}>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={camps.filter((r) => r[key] !== null).sort((a, b) => a[key] - b[key])} layout="vertical" margin={{ left: 10, right: 50 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="campaign_name" width={140} tick={{ fontSize: 12, fill: "#4B5268" }} axisLine={false} tickLine={false} />
              <Tooltip formatter={(v: any) => inr(v)} />
              <Bar dataKey={key} radius={[0, 6, 6, 0]} barSize={20}>
                {camps.filter((r) => r[key] !== null).sort((a, b) => a[key] - b[key]).map((r) => <Cell key={r.campaign_id} fill={r.flag === "scale" ? "#0E9F6E" : r.flag === "stop" ? "#D7263D" : "#F4A259"} />)}
                <LabelList dataKey={key} position="right" formatter={(v: any) => inr(v)} style={{ fontSize: 12, fontWeight: 700, fill: "#1D2340" }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {f && (
        <Card title="2026 projected outcome (saved plan)" right={<Link href="/campaigns" className="text-xs font-semibold text-[#3D5AFE] hover:underline">Edit plan →</Link>}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Kpi label="Base: verified visitors" value={num(f.totals.base_visitors)} sub={`${f.totals.growth_vs_2025 >= 0 ? "+" : ""}${pct(f.totals.growth_vs_2025)} vs 2025 (${num(f.totals.actual_2025_visitors)})`} tone="good" />
            <Kpi label="Stretch: verified visitors" value={num(f.totals.stretch_visitors)} sub="adds sponsor-funded reach, club bulk passes, extra show lift [A]" tone="warn" />
            <Kpi label="Registrations needed" value={num(f.totals.registrations)} sub={`from ${num(f.totals.identified)} identified`} />
            <Kpi label="Total budget" value={inr(f.totals.total_budget)} sub={`media ${inr(f.totals.media_budget)} + show-up engine`} />
            <Kpi label="Cost per visitor (base)" value={inr(f.totals.cost_per_visitor)} sub="vs 2025 actual on this dashboard" />
          </div>
        </Card>
      )}
    </div>
  );
}
