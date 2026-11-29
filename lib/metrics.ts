import { q } from "./db";

/* ------------------------------------------------------------------ *
 * Cleaning rules (from the RISA workbook "Read me"), applied to EVERY metric:
 *  1. Deduplicate exact import copies on stable IDs (v_* views use DISTINCT ON id).
 *  2. Only person_type = 'external' counts as identified people, registrants or visitors.
 *  3. A selected date means the END of that day (IST). Nothing dated later is used.
 *  4. Registration status = latest history version with effective_at <= snapshot.
 *  5. A visitor = distinct external person with an admitted AND verified check-in.
 *  6. Spend = net ledger amount (negative rows are vendor credits).
 *  7. Impressions / clicks / reach / sessions are anonymous counts, never unique people.
 * ------------------------------------------------------------------ */

export const snap = (date: string) => `${date} 23:59:59.999`;
const r1 = (n: number) => Math.round(n * 10) / 10;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const div = (a: number, b: number) => (b ? a / b : null);

export async function getSettings(): Promise<Record<string, number>> {
  const rows = await q<{ key: string; value: string }>("SELECT key, value FROM settings");
  const o: Record<string, number> = {};
  rows.forEach((r) => (o[r.key] = Number(r.value)));
  return o;
}

export async function getMeta() {
  const [ev] = await q("SELECT * FROM event LIMIT 1");
  const camps = await q("SELECT campaign_id, campaign_name, channel, owner_name, target_audience, objective, planned_start_at, planned_end_at FROM campaigns ORDER BY campaign_id");
  return {
    event: ev,
    defaultDate: String(ev?.history_end ?? "2025-04-20").slice(0, 10),
    minDate: String(ev?.history_start ?? "2025-01-15").slice(0, 10),
    eventDate: String(ev?.event_starts_at ?? "2025-04-12").slice(0, 10),
    campaigns: camps,
  };
}

export async function targetsAt(date: string) {
  const rows = await q("SELECT * FROM targets WHERE effective_at <= $1 ORDER BY effective_at DESC LIMIT 1", [snap(date)]);
  if (rows[0]) return rows[0];
  return (await q("SELECT * FROM targets ORDER BY effective_at ASC LIMIT 1"))[0];
}

/* ------------------------- Overview / funnel ------------------------- */
export async function overview(date: string) {
  const s = snap(date);
  const S = await getSettings();
  const meta = await getMeta();
  const t = await targetsAt(date);

  const [c] = await q(
    `WITH reg AS (SELECT * FROM v_registrations WHERE registered_at <= $1),
     st AS (SELECT DISTINCT ON (h.registration_id) h.registration_id, h.status
            FROM v_registration_history h JOIN reg ON reg.registration_id = h.registration_id
            WHERE h.effective_at <= $1 ORDER BY h.registration_id, h.effective_at DESC, h.history_id DESC),
     vis AS (SELECT DISTINCT person_id FROM v_verified_admissions WHERE occurred_at <= $1)
     SELECT
      (SELECT COUNT(*) FROM v_external_people WHERE first_seen_at <= $1)::int AS identified,
      (SELECT COUNT(*) FROM v_external_people WHERE first_seen_at <= $1 AND first_campaign_id IS NOT NULL)::int AS identified_campaign,
      (SELECT COUNT(*) FROM reg)::int AS registrations,
      (SELECT COUNT(DISTINCT person_id) FROM reg)::int AS registrants,
      (SELECT COUNT(*) FROM st WHERE status='confirmed')::int AS confirmed,
      (SELECT COUNT(*) FROM st WHERE status='interested')::int AS interested,
      (SELECT COUNT(*) FROM st WHERE status='cancelled')::int AS cancelled,
      (SELECT COUNT(*) FROM st WHERE status='waitlisted')::int AS waitlisted,
      (SELECT COUNT(*) FROM vis)::int AS visitors,
      (SELECT COUNT(*) FROM vis WHERE person_id IN (SELECT person_id FROM reg))::int AS registered_visitors,
      (SELECT COUNT(*) FROM reg r JOIN st ON st.registration_id=r.registration_id WHERE st.status='waitlisted' AND r.person_id IN (SELECT person_id FROM vis))::int AS waitlisted_attended,
      (SELECT COALESCE(SUM(marketing_spend_inr),0) FROM v_daily_marketing WHERE activity_date <= $2::date)::int AS spend,
      (SELECT COALESCE(SUM(impressions),0) FROM v_daily_marketing WHERE activity_date <= $2::date)::int AS impressions,
      (SELECT COALESCE(SUM(clicks),0) FROM v_daily_marketing WHERE activity_date <= $2::date)::int AS clicks,
      (SELECT COALESCE(SUM(landing_page_sessions),0) FROM v_daily_marketing WHERE activity_date <= $2::date)::int AS sessions,
      (SELECT COUNT(DISTINCT i.person_id) FROM v_interactions i JOIN v_external_people p ON p.person_id=i.person_id
         WHERE i.occurred_at <= $1 AND i.event_type='opted_out')::int AS opted_out,
      (SELECT COUNT(DISTINCT i.person_id) FROM v_interactions i JOIN reg ON reg.person_id=i.person_id
         WHERE i.occurred_at <= $1 AND i.event_type IN ('brochure_download','event_question_submitted','nurture_email_clicked'))::int AS engaged_registrants,
      (SELECT COUNT(*) FROM v_verified_admissions WHERE occurred_at <= $1)::int AS verified_admissions,
      (SELECT COUNT(*) FROM v_checkins WHERE occurred_at <= $1 AND NOT (result='admitted' AND verification='verified'))::int AS excluded_checkins`,
    [s, date]
  );

  // Registrations in trailing 14 days -> run-rate & in-season projection
  const [rr] = await q(
    `SELECT COUNT(*)::int AS n FROM v_registrations WHERE registered_at <= $1 AND registered_at > ($1::timestamp - interval '14 days')`,
    [s]
  );
  const eventDate = meta.eventDate;
  const daysLeft = Math.max(0, Math.round((Date.parse(eventDate) - Date.parse(date)) / 86400000));
  const runRate14 = rr.n / 14;
  const preEvent = date < eventDate;
  const requiredRunRate = preEvent && daysLeft > 0 ? Math.max(0, (t.registration_goal - c.registrations) / daysLeft) : null;
  const projRegs = preEvent ? Math.round(c.registrations + runRate14 * daysLeft) : c.registrations;
  const projVisitors = preEvent ? Math.round(projRegs * S.assumed_show_rate + S.walk_ins) : c.visitors;

  const goal = { identified: t.identified_goal, registrations: t.registration_goal, visitors: t.visitors_goal, budget: t.budget_inr };
  return {
    date, preEvent, daysToEvent: daysLeft, eventDate,
    targets: { ...goal, version: t.target_version, effective_at: t.effective_at },
    counts: c,
    attainment: {
      identified: r3(c.identified / goal.identified), registrations: r3(c.registrations / goal.registrations),
      visitors: r3(c.visitors / goal.visitors), budget_used: r3(c.spend / goal.budget),
    },
    rates: {
      ctr: r3(div(c.clicks, c.impressions) ?? 0),
      session_to_identified: r3(div(c.identified_campaign, c.sessions) ?? 0),
      identified_to_registered: r3(div(c.registrants, c.identified) ?? 0),
      registered_to_confirmed: r3(div(c.confirmed, c.registrations) ?? 0),
      registered_to_attended: preEvent ? null : r3(div(c.registered_visitors, c.registrants) ?? 0),
      confirmed_no_shows: preEvent ? null : Math.max(0, c.confirmed - c.registered_visitors),
      engaged_share: r3(div(c.engaged_registrants, c.registrants) ?? 0),
      optout_rate: r3(div(c.opted_out, c.identified) ?? 0),
      cost_per_visitor: c.visitors ? Math.round(c.spend / c.visitors) : null,
      cost_per_registration: c.registrations ? Math.round(c.spend / c.registrations) : null,
    },
    pacing: {
      runRate14: r1(runRate14), requiredRunRate: requiredRunRate === null ? null : r1(requiredRunRate),
      onTrack: requiredRunRate === null ? null : runRate14 >= 0.85 * requiredRunRate,
      projectedRegistrations: projRegs, projectedVisitors: projVisitors,
      projectionBasis: preEvent
        ? `Trailing 14-day registration rate (${r1(runRate14)}/day) x ${daysLeft} days left; visitors = registrations x ${S.assumed_show_rate} assumed show rate [A] + ${S.walk_ins} walk-ins [A]`
        : "Event finished: actual verified visitors",
    },
  };
}

/* ------------------------- Campaign metrics ------------------------- */
export type CampaignRow = Record<string, any>;
export async function campaignStats(date: string): Promise<CampaignRow[]> {
  const s = snap(date);
  const S = await getSettings();
  const meta = await getMeta();
  const preEvent = date < meta.eventDate;
  const rows = await q(
    `WITH reg AS (SELECT * FROM v_registrations WHERE registered_at <= $1),
     st AS (SELECT DISTINCT ON (h.registration_id) h.registration_id, h.status
            FROM v_registration_history h JOIN reg ON reg.registration_id = h.registration_id
            WHERE h.effective_at <= $1 ORDER BY h.registration_id, h.effective_at DESC, h.history_id DESC),
     vis AS (SELECT DISTINCT person_id FROM v_verified_admissions WHERE occurred_at <= $1),
     reg1 AS (SELECT DISTINCT ON (person_id) person_id, campaign_id FROM reg ORDER BY person_id, registered_at),
     vis_attr AS (SELECT COALESCE(r.campaign_id, p.first_campaign_id, 'UNATTRIBUTED') AS campaign_id, COUNT(*)::int AS visitors
                  FROM vis v LEFT JOIN reg1 r ON r.person_id=v.person_id LEFT JOIN v_people p ON p.person_id=v.person_id GROUP BY 1),
     dm AS (SELECT campaign_id, SUM(marketing_spend_inr)::int spend, SUM(impressions)::int impressions, SUM(clicks)::int clicks,
              SUM(landing_page_sessions)::int sessions, SUM(registration_starts)::int registration_starts
            FROM v_daily_marketing WHERE activity_date <= $2::date GROUP BY 1),
     idn AS (SELECT first_campaign_id campaign_id, COUNT(*)::int identified FROM v_external_people WHERE first_seen_at <= $1 GROUP BY 1),
     rg AS (SELECT r.campaign_id, COUNT(*)::int registrations,
              COUNT(*) FILTER (WHERE st.status='confirmed')::int confirmed,
              COUNT(*) FILTER (WHERE st.status='cancelled')::int cancelled,
              COUNT(*) FILTER (WHERE st.status='waitlisted')::int waitlisted,
              COUNT(*) FILTER (WHERE r.person_id IN (SELECT person_id FROM vis))::int registered_attended
            FROM reg r LEFT JOIN st ON st.registration_id=r.registration_id GROUP BY 1),
     oo AS (SELECT i.campaign_id, COUNT(DISTINCT i.person_id)::int opted_out FROM v_interactions i JOIN v_external_people p ON p.person_id=i.person_id
            WHERE i.occurred_at <= $1 AND i.event_type='opted_out' GROUP BY 1),
     en AS (SELECT r.campaign_id, COUNT(DISTINCT r.person_id)::int engaged FROM reg r JOIN v_interactions i ON i.person_id=r.person_id
            WHERE i.occurred_at <= $1 AND i.event_type IN ('brochure_download','event_question_submitted','nurture_email_clicked') GROUP BY 1)
     SELECT c.campaign_id, c.campaign_name, c.channel, c.owner_name,
       COALESCE(dm.spend,0) spend, COALESCE(dm.impressions,0) impressions, COALESCE(dm.clicks,0) clicks, COALESCE(dm.sessions,0) sessions,
       COALESCE(dm.registration_starts,0) registration_starts, COALESCE(idn.identified,0) identified,
       COALESCE(rg.registrations,0) registrations, COALESCE(rg.confirmed,0) confirmed, COALESCE(rg.cancelled,0) cancelled,
       COALESCE(rg.waitlisted,0) waitlisted, COALESCE(rg.registered_attended,0) registered_attended,
       COALESCE(va.visitors,0) visitors, COALESCE(oo.opted_out,0) opted_out, COALESCE(en.engaged,0) engaged
     FROM campaigns c LEFT JOIN dm ON dm.campaign_id=c.campaign_id LEFT JOIN idn ON idn.campaign_id=c.campaign_id
       LEFT JOIN rg ON rg.campaign_id=c.campaign_id LEFT JOIN vis_attr va ON va.campaign_id=c.campaign_id
       LEFT JOIN oo ON oo.campaign_id=c.campaign_id LEFT JOIN en ON en.campaign_id=c.campaign_id
     ORDER BY c.campaign_id`,
    [s, date]
  );
  const [un] = await q(
    `WITH reg AS (SELECT * FROM v_registrations WHERE registered_at <= $1),
     reg1 AS (SELECT DISTINCT ON (person_id) person_id, campaign_id FROM reg ORDER BY person_id, registered_at),
     vis AS (SELECT DISTINCT person_id FROM v_verified_admissions WHERE occurred_at <= $1)
     SELECT COUNT(*)::int n FROM vis v LEFT JOIN reg1 r ON r.person_id=v.person_id LEFT JOIN v_people p ON p.person_id=v.person_id
     WHERE r.campaign_id IS NULL AND p.first_campaign_id IS NULL`, [s]);

  const totSpend = rows.reduce((a, r) => a + r.spend, 0), totRegs = rows.reduce((a, r) => a + r.registrations, 0);
  const blendedCpr = totRegs ? totSpend / totRegs : null;
  const out = rows.map((r) => {
    const showRate = preEvent ? null : div(r.registered_attended, r.registrations);
    const cpv = r.visitors ? r.spend / r.visitors : null;
    const cpr = r.registrations ? r.spend / r.registrations : null;
    const optoutRate = div(r.opted_out, r.identified) ?? 0;
    let flag = "change";
    const reasons: string[] = [];
    if (preEvent) {
      // Show rates are unknown before the event, so judge cost per registration RELATIVE to the blended average.
      if (cpr === null || blendedCpr === null) reasons.push("Not enough data yet");
      else if (cpr > 1.5 * blendedCpr) { flag = "stop"; reasons.push(`₹${Math.round(cpr)}/registration is >1.5× the blended ₹${Math.round(blendedCpr)} (pre-event rule)`); }
      else if (cpr <= 0.8 * blendedCpr) { flag = "scale"; reasons.push(`₹${Math.round(cpr)}/registration ≤ 0.8× the blended ₹${Math.round(blendedCpr)} (pre-event rule)`); }
      else reasons.push(`₹${Math.round(cpr)}/registration within 0.8–1.5× of the blended ₹${Math.round(blendedCpr)}; show rate unknown until the event`);
    } else if (cpv !== null) {
      if (cpv > S.threshold_stop_cpv) { flag = "stop"; reasons.push(`₹${Math.round(cpv)}/visitor > ₹${S.threshold_stop_cpv} stop line`); }
      else if (cpv <= S.threshold_scale_cpv && (showRate ?? 0) >= S.threshold_scale_show) { flag = "scale"; reasons.push(`₹${Math.round(cpv)}/visitor ≤ ₹${S.threshold_scale_cpv} and show ${Math.round((showRate ?? 0) * 100)}% ≥ ${Math.round(S.threshold_scale_show * 100)}%`); }
      else reasons.push(`₹${Math.round(cpv)}/visitor between scale and stop lines${(showRate ?? 0) < S.threshold_scale_show ? `, show ${Math.round((showRate ?? 0) * 100)}% below ${Math.round(S.threshold_scale_show * 100)}%` : ""}`);
    } else reasons.push("No verified visitors attributed");
    if (optoutRate > 2 * S.threshold_optout_rate) { flag = "stop"; reasons.push(`opt-outs ${Math.round(optoutRate * 100)}% of identified > ${Math.round(2 * S.threshold_optout_rate * 100)}%`); }
    else if (optoutRate > S.threshold_optout_rate && flag === "scale") { flag = "change"; reasons.push(`opt-outs ${Math.round(optoutRate * 100)}% above ${Math.round(S.threshold_optout_rate * 100)}% guardrail`); }
    return {
      ...r,
      ctr: r3(div(r.clicks, r.impressions) ?? 0),
      session_to_identified: r3(div(r.identified, r.sessions) ?? 0),
      identified_to_registered: r3(div(r.registrations, r.identified) ?? 0),
      show_rate: showRate === null ? null : r3(showRate),
      cost_per_identified: r.identified ? Math.round(r.spend / r.identified) : null,
      cost_per_registration: r.registrations ? Math.round(r.spend / r.registrations) : null,
      cost_per_visitor: cpv === null ? null : Math.round(cpv),
      optout_rate: r3(optoutRate),
      engaged_share: r3(div(r.engaged, r.registrations) ?? 0),
      flag, flag_reason: reasons.join("; "),
    };
  });
  return Object.assign(out, { unattributedVisitors: un.n, blendedCostPerRegistration: blendedCpr === null ? null : Math.round(blendedCpr) });
}

/* ------------------------- Trends ------------------------- */
export async function trend(date: string, metric: string, grain: "day" | "week" = "week", campaignId?: string) {
  const s = snap(date);
  const bucket = grain === "day" ? "day" : "week";
  const cf = campaignId ? " AND campaign_id = $2" : "";
  const p = campaignId ? [s, campaignId] : [s];
  let sql = "";
  switch (metric) {
    case "registrations":
      sql = `SELECT date_trunc('${bucket}', registered_at)::date AS period, COUNT(*)::int AS value FROM v_registrations WHERE registered_at <= $1${cf} GROUP BY 1 ORDER BY 1`; break;
    case "identified":
      sql = `SELECT date_trunc('${bucket}', first_seen_at)::date AS period, COUNT(*)::int AS value FROM v_external_people WHERE first_seen_at <= $1${campaignId ? " AND first_campaign_id = $2" : ""} GROUP BY 1 ORDER BY 1`; break;
    case "spend":
      sql = `SELECT date_trunc('${bucket}', activity_date)::date AS period, SUM(marketing_spend_inr)::int AS value FROM v_daily_marketing WHERE activity_date <= $1::date${cf} GROUP BY 1 ORDER BY 1`; break;
    case "sessions":
      sql = `SELECT date_trunc('${bucket}', activity_date)::date AS period, SUM(landing_page_sessions)::int AS value FROM v_daily_marketing WHERE activity_date <= $1::date${cf} GROUP BY 1 ORDER BY 1`; break;
    case "visitors":
      sql = `SELECT date_trunc('${bucket}', first_at)::date AS period, COUNT(*)::int AS value FROM (SELECT person_id, MIN(occurred_at) first_at, MIN(campaign_id) campaign_id FROM v_verified_admissions WHERE occurred_at <= $1 GROUP BY person_id) x WHERE true${cf} GROUP BY 1 ORDER BY 1`; break;
    case "opt_outs":
      sql = `SELECT date_trunc('${bucket}', occurred_at)::date AS period, COUNT(*)::int AS value FROM v_interactions WHERE occurred_at <= $1 AND event_type='opted_out'${cf} GROUP BY 1 ORDER BY 1`; break;
    default: throw new Error(`Unknown metric ${metric}. Use registrations, identified, spend, sessions, visitors, opt_outs.`);
  }
  const rows = await q<{ period: string; value: number }>(sql, p);
  return rows.map((r, i) => ({
    period: String(r.period).slice(0, 10), value: Number(r.value),
    change_vs_prev: i > 0 && rows[i - 1].value ? r3((Number(r.value) - Number(rows[i - 1].value)) / Number(rows[i - 1].value)) : null,
  }));
}

/* ------------------------- 2026 plan forecast ------------------------- */
export async function planRows() {
  return q(`SELECT p.*, c.campaign_name FROM plan_2026 p JOIN campaigns c ON c.campaign_id=p.campaign_id ORDER BY p.budget_inr DESC`);
}

export async function forecast(overrides: { campaign_id: string; budget_inr?: number; status?: string }[] = [], settingOverrides: Record<string, number> = {}) {
  const meta = await getMeta();
  const S = { ...(await getSettings()), ...settingOverrides };
  const base = await campaignStats(meta.defaultDate); // full 2025 history = baseline rates
  const plan = await planRows();
  const lines = plan.map((p) => {
    const o = overrides.find((x) => x.campaign_id === p.campaign_id) || {};
    const status = (o as any).status ?? p.status;
    const budget = status === "paused" ? 0 : Number((o as any).budget_inr ?? p.budget_inr);
    const b = base.find((x) => x.campaign_id === p.campaign_id)!;
    if (!b || !b.identified || !b.spend) return { campaign_id: p.campaign_id, campaign_name: p.campaign_name, budget_inr: budget, status, identified: 0, registrations: 0, visitors: 0, visitors_no_lift: 0, note: "No 2025 baseline" };
    const cpi = (b.spend / b.identified) * (budget < b.spend ? p.cpi_factor : 1);
    const ident = budget <= b.spend ? budget / cpi : b.spend / cpi + (budget - b.spend) / (cpi * S.marginal_cost_multiplier);
    const i2r = b.registrations / b.identified;
    const regs = ident * i2r;
    const showBase = p.show_rate_override ?? (b.registrations ? b.registered_attended / b.registrations : 0);
    const show = Math.min(0.95, showBase + S.show_up_lift);
    return {
      campaign_id: p.campaign_id, campaign_name: p.campaign_name, budget_inr: budget, status,
      baseline_2025: { spend: b.spend, identified: b.identified, registrations: b.registrations, visitors: b.visitors, cost_per_identified: Math.round(b.spend / b.identified), identified_to_registered: r3(i2r), show_rate: r3(b.registered_attended / b.registrations) },
      identified: Math.round(ident), registrations: Math.round(regs), visitors: Math.round(regs * show), visitors_no_lift: Math.round(regs * Math.min(0.95, showBase)),
      cost_per_visitor: regs * show ? Math.round(budget / (regs * show)) : null,
    };
  });
  const sum = (k: string) => lines.reduce((a, l: any) => a + (l[k] || 0), 0);
  const mediaBudget = sum("budget_inr");
  const totalBudget = mediaBudget + S.show_up_engine_budget;
  const regVisitors = sum("visitors");
  const baseVisitors = regVisitors + S.walk_ins + S.waitlist_saves;
  const stretchSponsor = Math.round((S.sponsor_funded_budget ?? 150000) / 337);
  const stretchExtraLift = Math.round(sum("registrations") * (S.stretch_extra_lift ?? 0.04));
  const stretch = baseVisitors + stretchSponsor + (S.club_bulk_add ?? 250) + stretchExtraLift;
  const actual2025 = (await overview(meta.defaultDate)).counts.visitors;
  return {
    assumptions: {
      marginal_cost_multiplier: S.marginal_cost_multiplier, show_up_lift: S.show_up_lift, walk_ins: S.walk_ins,
      waitlist_saves: S.waitlist_saves, show_up_engine_budget: S.show_up_engine_budget,
      method: "Per campaign: 2025 cost per identified person, identified→registered and show rate [D]. Spend above 2025 level costs x multiplier per lead [A]. Show-up engine adds a flat lift to show rate [A].",
    },
    lines,
    totals: {
      media_budget: mediaBudget, total_budget: totalBudget, identified: sum("identified"), registrations: sum("registrations"),
      registered_visitors: regVisitors, base_visitors: baseVisitors, stretch_visitors: stretch,
      cost_per_visitor: Math.round(totalBudget / baseVisitors), actual_2025_visitors: actual2025,
      growth_vs_2025: r3(baseVisitors / actual2025 - 1),
    },
    stretch_components: { sponsor_funded_reach: stretchSponsor, club_bulk_passes: S.club_bulk_add ?? 250, extra_show_lift: stretchExtraLift },
  };
}

/* ------------------------- Diagnosis ------------------------- */
export async function insights(date: string) {
  const ov = await overview(date);
  const camps = await campaignStats(date);
  const S = await getSettings();
  const out: { severity: "high" | "medium" | "good"; title: string; detail: string }[] = [];
  const att = ov.attainment;
  const stages = [
    ["identified people", att.identified], ["registrations", att.registrations], ...(ov.preEvent ? [] : [["verified visitors", att.visitors]]),
  ] as [string, number][];
  const worst = stages.slice().sort((a, b) => a[1] - b[1])[0];
  if (worst[1] < 1) out.push({ severity: "high", title: `Bottleneck: ${worst[0]} at ${Math.round(worst[1] * 100)}% of goal`, detail: stages.map(([n, v]) => `${n} ${Math.round(v * 100)}%`).join(" · ") + ` (targets: ${ov.targets.version})` });
  if (ov.pacing.requiredRunRate !== null && !ov.pacing.onTrack)
    out.push({ severity: "high", title: `Registration run-rate ${ov.pacing.runRate14}/day vs ${ov.pacing.requiredRunRate}/day needed`, detail: `Below 85% of required pace with ${ov.daysToEvent} days to the event. Projected registrations: ${ov.pacing.projectedRegistrations} vs goal ${ov.targets.registrations}.` });
  if (!ov.preEvent && ov.rates.confirmed_no_shows)
    out.push({ severity: "high", title: `${ov.rates.confirmed_no_shows} confirmed registrants did not attend`, detail: `Registered → attended ${Math.round((ov.rates.registered_to_attended ?? 0) * 100)}%. ${ov.counts.waitlisted} registrations ended waitlisted, ${ov.counts.waitlisted_attended} of them attended.` });
  const withCpv = camps.filter((c) => c.cost_per_visitor !== null || c.cost_per_registration !== null);
  const key = ov.preEvent ? "cost_per_registration" : "cost_per_visitor";
  const sorted = withCpv.slice().sort((a, b) => (a[key] ?? 1e9) - (b[key] ?? 1e9));
  if (sorted.length >= 2) {
    const best = sorted[0], worstC = sorted[sorted.length - 1];
    out.push({ severity: "good", title: `Most efficient: ${best.campaign_name} at ₹${best[key]}/${ov.preEvent ? "registration" : "visitor"}`, detail: `Show rate ${best.show_rate === null ? "unknown until the event" : Math.round(best.show_rate * 100) + "%"}; spend ₹${best.spend.toLocaleString("en-IN")}.` });
    out.push({ severity: "medium", title: `Least efficient: ${worstC.campaign_name} at ₹${worstC[key]}/${ov.preEvent ? "registration" : "visitor"}`, detail: `${Math.round((worstC.spend / Math.max(1, ov.counts.spend)) * 100)}% of spend; show rate ${worstC.show_rate === null ? "unknown until the event" : Math.round(worstC.show_rate * 100) + "%"}.` });
  }
  const totalOpt = camps.reduce((a, c) => a + c.opted_out, 0);
  const topOpt = camps.slice().sort((a, b) => b.opted_out - a.opted_out)[0];
  if (totalOpt && topOpt.opted_out / totalOpt > 0.35)
    out.push({ severity: "medium", title: `${topOpt.campaign_name} drives ${Math.round((topOpt.opted_out / totalOpt) * 100)}% of opt-outs`, detail: `${topOpt.opted_out} of ${totalOpt} opt-outs; ${Math.round(topOpt.optout_rate * 100)}% of the people it identified (guardrail ${S.threshold_optout_rate * 100}%).` });
  if (ov.counts.registrants)
    out.push({ severity: "medium", title: `Engaged share of registrants: ${Math.round(ov.rates.engaged_share * 100)}%`, detail: "Engaged = brochure download, question submitted or nurture email clicked. In 2025, engaged registrants attended 74% vs 61% for others [D]." });
  out.push({ severity: "medium", title: `Budget used: ₹${ov.counts.spend.toLocaleString("en-IN")} of ₹${ov.targets.budget.toLocaleString("en-IN")} (${Math.round(att.budget_used * 100)}%)`, detail: `Blended cost per ${ov.preEvent ? "registration ₹" + ov.rates.cost_per_registration : "visitor ₹" + ov.rates.cost_per_visitor}.` });
  return out;
}

export const DATA_LIMITS = [
  "Unique reach: impressions, clicks, reach and sessions are anonymous counts; summing them does not give unique people.",
  "Causal impact: campaign attribution is a recorded source relationship, not proof a campaign caused attendance; sponsor activations record association only.",
  "Venue capacity, ticket price, revenue, demographics, college names and student satisfaction are not in the dataset.",
  "Why someone did not attend is not recorded.",
  "2026 numbers are model forecasts built on 2025 rates plus labelled assumptions, not observations.",
];
