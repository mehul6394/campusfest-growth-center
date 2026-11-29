import * as XLSX from "xlsx";
import { rawExec, rawQuery, refreshClean } from "./db";

// Excel serial -> 'YYYY-MM-DD HH:MM:SS' wall-clock string (no timezone shifting).
function ts(v: any): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") {
    const ms = Math.round((v - 25569) * 86400 * 1000);
    return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
  }
  const s = String(v).trim();
  return s ? s.replace("T", " ").slice(0, 19) : null;
}
const num = (v: any) => (v === null || v === undefined || v === "" ? null : Number(v));
const str = (v: any) => (v === null || v === undefined || v === "" ? null : String(v));

function sheet(wb: XLSX.WorkBook, names: string[]): any[] {
  const n = names.find((x) => wb.SheetNames.includes(x));
  if (!n) throw new Error(`Workbook is missing sheet: ${names[0]}`);
  return XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: null, raw: true });
}

async function bulkInsert(table: string, cols: string[], rows: any[][]) {
  const chunk = 400;
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const params: any[] = [];
    const values = part.map((r) => "(" + r.map((v) => { params.push(v); return "$" + params.length; }).join(",") + ")").join(",");
    await rawQuery(`INSERT INTO ${table} (${cols.join(",")}) VALUES ${values}`, params);
  }
}

export const DEFAULT_PLAN: Record<string, { budget: number; decision: string; cpi?: number; show?: number; notes: string }> = {
  C05: { budget: 60000, decision: "scale", notes: "Squad Referrals: rewards paid only on verified check-in" },
  C04: { budget: 75000, decision: "scale", notes: "Club Squad Passes via clubs and cultural committees" },
  C01: { budget: 50000, decision: "change", notes: "Ambassador 2.0: pay on verified check-ins, not leads" },
  C06: { budget: 20000, decision: "change", notes: "Always-on organic search content" },
  C07: { budget: 20000, decision: "change", notes: "Interest communities, low-frequency contact" },
  C02: { budget: 35000, decision: "stop", cpi: 0.8, show: 0.62, notes: "Prospecting stopped; retargeting warm audiences only [A: cost x0.8, show 62%]" },
  C03: { budget: 20000, decision: "stop", notes: "Creators only when sponsor-funded" },
};
export const DEFAULT_SETTINGS: Record<string, string> = {
  marginal_cost_multiplier: "1.6",
  show_up_lift: "0.04",
  walk_ins: "125",
  waitlist_saves: "50",
  show_up_engine_budget: "20000",
  assumed_show_rate: "0.69",
  threshold_scale_cpv: "110",
  threshold_stop_cpv: "150",
  threshold_scale_show: "0.78",
  threshold_optout_rate: "0.05",
  sponsor_funded_budget: "150000",
  club_bulk_add: "250",
  stretch_extra_lift: "0.04",
};

/** Replace all source data with the workbook contents. App data (plan, tasks) is kept unless resetApp. */
export async function importWorkbook(buf: Buffer, actor = "import", resetApp = false) {
  const wb = XLSX.read(buf, { type: "buffer", cellDates: false });
  const ev = sheet(wb, ["Event"]);
  const tg = sheet(wb, ["Targets"]);
  const cp = sheet(wb, ["Campaigns"]);
  const dm = sheet(wb, ["Daily Marketing"]);
  const pp = sheet(wb, ["People"]);
  const ie = sheet(wb, ["Interest and Engagement"]);
  const rg = sheet(wb, ["Registrations"]);
  const rh = sheet(wb, ["Registration History"]);
  const ck = sheet(wb, ["Check-ins"]);

  await rawExec("TRUNCATE event, targets, campaigns, daily_marketing, people, interactions, registrations, registration_history, checkins RESTART IDENTITY");
  await bulkInsert("event", ["event_name", "history_start", "history_end", "event_starts_at", "event_ends_at", "timezone", "currency"],
    ev.map((r) => [str(r.event_name), ts(r.history_start), ts(r.history_end), ts(r.event_starts_at), ts(r.event_ends_at), str(r.timezone), str(r.currency)]));
  await bulkInsert("targets", ["effective_at", "identified_goal", "registration_goal", "visitors_goal", "budget_inr", "target_version"],
    tg.map((r) => [ts(r.effective_at), num(r.identified_external_people_goal), num(r.registration_goal), num(r.unique_external_visitors_goal), num(r.marketing_budget_inr), str(r.target_version)]));
  await bulkInsert("campaigns", ["campaign_id", "campaign_name", "channel", "target_audience", "objective", "owner_name", "owner_id", "created_at", "planned_start_at", "planned_end_at"],
    cp.map((r) => [str(r.campaign_id), str(r.campaign_name), str(r.channel), str(r.target_audience), str(r.objective), str(r.owner_name), str(r.owner_id), ts(r.created_at), ts(r.planned_start_at), ts(r.planned_end_at)]));
  await bulkInsert("daily_marketing", ["activity_id", "campaign_id", "activity_date", "impressions", "clicks", "reported_reach", "landing_page_sessions", "registration_starts", "marketing_spend_inr", "platform", "owner_name"],
    dm.map((r) => [str(r.activity_id), str(r.campaign_id), ts(r.activity_date)?.slice(0, 10), num(r.impressions), num(r.clicks), num(r.reported_reach), num(r.landing_page_sessions), num(r.registration_starts), num(r.marketing_spend_inr), str(r.platform), str(r.owner_name)]));
  await bulkInsert("people", ["person_id", "person_name", "person_type", "first_seen_at", "first_touch_source", "first_campaign_id", "owner_name"],
    pp.map((r) => [str(r.person_id), str(r.person_name), str(r.person_type), ts(r.first_seen_at), str(r.first_touch_source), str(r.first_campaign_id), str(r.owner_name)]));
  await bulkInsert("interactions", ["interaction_id", "person_id", "campaign_id", "occurred_at", "event_type"],
    ie.map((r) => [str(r.interaction_id), str(r.person_id), str(r.campaign_id), ts(r.occurred_at), str(r.event_type)]));
  await bulkInsert("registrations", ["registration_id", "person_id", "campaign_id", "registered_at"],
    rg.map((r) => [str(r.registration_id), str(r.person_id), str(r.campaign_id), ts(r.registered_at)]));
  await bulkInsert("registration_history", ["history_id", "registration_id", "person_id", "campaign_id", "effective_at", "status"],
    rh.map((r) => [str(r.history_id), str(r.registration_id), str(r.person_id), str(r.campaign_id), ts(r.effective_at), str(r.status)]));
  await bulkInsert("checkins", ["event_id", "person_id", "registration_id", "campaign_id", "occurred_at", "result", "verification", "source"],
    ck.map((r) => [str(r.event_id), str(r.person_id), str(r.registration_id), str(r.campaign_id), ts(r.occurred_at), str(r.result), str(r.verification), str(r.source)]));

  await refreshClean();
  if (resetApp) await rawExec("TRUNCATE plan_2026, tasks, settings, change_log RESTART IDENTITY");
  // Seed plan + settings if absent
  const camps = await rawQuery("SELECT campaign_id, owner_name FROM campaigns");
  for (const c of camps) {
    const d = DEFAULT_PLAN[c.campaign_id] ?? { budget: 0, decision: "change", notes: "" };
    await rawQuery(
      `INSERT INTO plan_2026 (campaign_id, budget_inr, owner_name, decision, cpi_factor, show_rate_override, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (campaign_id) DO NOTHING`,
      [c.campaign_id, d.budget, c.owner_name, d.decision, d.cpi ?? 1, d.show ?? null, d.notes]);
  }
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS))
    await rawQuery("INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING", [k, v]);
  const nTasks = await rawQuery("SELECT COUNT(*)::int AS n FROM tasks");
  if (!nTasks[0].n) {
    const seedTasks = [
      ["Build WhatsApp reminder cadence (T-21/T-7/T-2/T-1)", "Show-up Engine: confirm-or-release flow and waitlist auto-promotion", null, "Growth PM", "2026-02-10", "in_progress", "high"],
      ["Pilot Squad Referrals at 2 colleges", "Test cash vs experience rewards; pay only on verified check-in", "C05", "Dev Malhotra", "2026-02-14", "todo", "high"],
      ["Sign first 10 clubs for Club Squad Passes", "Test 5-pack vs 10-pack pricing", "C04", "Meera Iyer", "2026-02-17", "todo", "high"],
      ["Switch Paid Social to retargeting-only audiences", "Stop cold prospecting; cap at Rs 35k", "C02", "Arjun Verma", "2026-02-07", "todo", "medium"],
    ];
    for (const t of seedTasks)
      await rawQuery("INSERT INTO tasks (title, description, campaign_id, owner_name, due_date, status, priority, source) VALUES ($1,$2,$3,$4,$5,$6,$7,'seed')", t);
  }
  await rawQuery("INSERT INTO change_log (actor, entity, entity_id, action, detail) VALUES ($1,'dataset','all','import',$2)",
    [actor, JSON.stringify({ people: pp.length, registrations: rg.length, checkins: ck.length, daily_rows: dm.length })]);
  return { people: pp.length, registrations: rg.length, history: rh.length, checkins: ck.length, daily: dm.length, interactions: ie.length };
}
