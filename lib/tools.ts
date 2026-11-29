import { q } from "./db";
import { overview, campaignStats, trend, insights, forecast, getMeta, DATA_LIMITS, planRows } from "./metrics";

export const DATA_DICTIONARY = `
Clean, deduplicated tables/views you can query with run_sql (PostgreSQL). Timestamps are IST wall-clock (timestamp without time zone).
- campaigns(campaign_id, campaign_name, channel, target_audience, objective, owner_name, planned_start_at, planned_end_at)
- targets(effective_at, identified_goal, registration_goal, visitors_goal, budget_inr, target_version)  -- use the latest row with effective_at <= snapshot
- event(event_name, history_start, history_end, event_starts_at, event_ends_at)
- v_people(person_id, person_name, person_type['external','internal','staff','test'], first_seen_at, first_touch_source['campaign','walk_in','internal_registration','event_access'], first_campaign_id)
- v_external_people (same columns, external only)
- v_registrations(registration_id, person_id, campaign_id, registered_at)  -- external people only
- v_registration_history(history_id, registration_id, person_id, campaign_id, effective_at, status['interested','confirmed','cancelled','waitlisted'])
- v_registration_latest_status(registration_id, person_id, campaign_id, status, effective_at)  -- latest status on full data
- v_checkins(event_id, person_id, registration_id, campaign_id, occurred_at, result['admitted','denied','pending'], verification['verified','unverified'], source['scanner','manual'])
- v_verified_admissions (v_checkins filtered to external + admitted + verified)
- v_visitors(person_id, first_admitted_at, days_attended, attributed_campaign_id)  -- one row per unique verified external visitor
- v_daily_marketing(activity_id, campaign_id, activity_date, impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr, platform)
- v_interactions(interaction_id, person_id, campaign_id, occurred_at, event_type['page_visit','registration_start','brochure_download','nurture_email_sent','nurture_email_opened','nurture_email_clicked','opted_out','event_question_submitted'])
- plan_2026(campaign_id, budget_inr, owner_name, status, decision, cpi_factor, show_rate_override, notes)
- tasks(id, title, description, campaign_id, owner_name, due_date, status['todo','in_progress','done','blocked'], priority, source, created_at)
For an as-of-date question, filter every timestamp column to <= 'YYYY-MM-DD 23:59:59' and pick the latest registration_history row per registration_id with effective_at <= that time.
`;

const S = (description: string) => ({ type: "STRING", description });
const N = (description: string) => ({ type: "NUMBER", description });

export const toolDeclarations = [
  { name: "get_overview", description: "Funnel totals, targets in force, attainment, conversion rates, spend vs budget, registration run-rate and projection as of a snapshot date.",
    parameters: { type: "OBJECT", properties: { snapshot_date: S("YYYY-MM-DD; end of that day IST") }, required: ["snapshot_date"] } },
  { name: "get_campaign_metrics", description: "Per-campaign spend, identified, registrations, confirmed/cancelled/waitlisted, visitors, show rate, cost per identified/registration/visitor, opt-outs, engaged share and the scale/change/stop flag with its reason, as of a snapshot date.",
    parameters: { type: "OBJECT", properties: { snapshot_date: S("YYYY-MM-DD"), campaign_id: S("Optional C01..C07 to return one campaign") }, required: ["snapshot_date"] } },
  { name: "get_trend", description: "Time series by week or day, with change vs previous period. Use to explain changes over time.",
    parameters: { type: "OBJECT", properties: { metric: S("registrations | identified | visitors | spend | sessions | opt_outs"), grain: S("week | day"), snapshot_date: S("YYYY-MM-DD"), campaign_id: S("Optional campaign filter") }, required: ["metric", "snapshot_date"] } },
  { name: "get_insights", description: "Rule-based diagnosis as of a snapshot date: bottleneck stage, pacing alarm, no-shows, best/worst campaigns, opt-out concentration, engagement, budget use.",
    parameters: { type: "OBJECT", properties: { snapshot_date: S("YYYY-MM-DD") }, required: ["snapshot_date"] } },
  { name: "get_plan_forecast", description: "The saved 2026 campaign plan and its forecast (identified, registrations, visitors, base and stretch). Pass overrides to run a what-if WITHOUT saving.",
    parameters: { type: "OBJECT", properties: {
      budget_overrides: { type: "ARRAY", description: "Optional what-if budgets", items: { type: "OBJECT", properties: { campaign_id: S("C01..C07"), budget_inr: N("New budget in INR") }, required: ["campaign_id", "budget_inr"] } },
      show_up_lift: N("Optional what-if show-rate lift, e.g. 0.06"), marginal_cost_multiplier: N("Optional what-if cost multiplier on spend above 2025 level") } } },
  { name: "list_tasks", description: "List tasks in the management tool.",
    parameters: { type: "OBJECT", properties: { status: S("Optional todo | in_progress | done | blocked"), campaign_id: S("Optional"), owner_name: S("Optional") } } },
  { name: "run_sql", description: "Run ONE read-only SELECT query on the clean views for questions the other tools cannot answer. Max 200 rows. See the data dictionary in your instructions.",
    parameters: { type: "OBJECT", properties: { sql: S("A single SELECT or WITH ... SELECT statement"), purpose: S("What this query answers") }, required: ["sql", "purpose"] } },
  { name: "propose_task", description: "Draft a task in the management tool. It is NOT saved until the user clicks Confirm in the chat.",
    parameters: { type: "OBJECT", properties: { title: S("Short action title"), description: S("What and why, citing the data"), campaign_id: S("Optional C01..C07"), owner_name: S("Owner; default to the campaign owner"), due_date: S("YYYY-MM-DD"), priority: S("high | medium | low") }, required: ["title", "description"] } },
  { name: "propose_plan_change", description: "Draft a change to the 2026 plan for one campaign (budget, status, decision). NOT saved until the user confirms.",
    parameters: { type: "OBJECT", properties: { campaign_id: S("C01..C07"), budget_inr: N("Optional new budget"), status: S("Optional active | paused"), decision: S("Optional scale | change | stop"), reason: S("Data-backed reason") }, required: ["campaign_id", "reason"] } },
  { name: "get_data_limits", description: "What the dataset cannot answer. Call when a question may need data that does not exist.", parameters: { type: "OBJECT", properties: {} } },
];

function guardSql(sql: string) {
  const s = sql.trim().replace(/;+\s*$/, "");
  if (s.includes(";")) throw new Error("Only one statement is allowed.");
  if (!/^(select|with)\b/i.test(s)) throw new Error("Only SELECT queries are allowed.");
  if (/\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|call|do|vacuum|refresh|set|reset|lock|comment|pg_sleep|dblink)\b/i.test(s))
    throw new Error("Query contains a forbidden keyword; this tool is read-only.");
  return s;
}

export type Proposal = { id: string; kind: "task" | "plan_change"; payload: any; summary: string };

export async function runTool(name: string, args: any, ctx: { proposals: Proposal[] }) {
  const meta = await getMeta();
  const date = args?.snapshot_date || meta.defaultDate;
  switch (name) {
    case "get_overview": return overview(date);
    case "get_campaign_metrics": {
      const rows = await campaignStats(date);
      const unattributed = (rows as any).unattributedVisitors;
      const data = args.campaign_id ? rows.filter((r) => r.campaign_id === args.campaign_id) : rows;
      return { snapshot_date: date, campaigns: data, unattributed_visitors_walk_ins: unattributed };
    }
    case "get_trend": return { metric: args.metric, grain: args.grain || "week", series: await trend(date, args.metric, args.grain === "day" ? "day" : "week", args.campaign_id) };
    case "get_insights": return { snapshot_date: date, insights: await insights(date) };
    case "get_plan_forecast": {
      const so: Record<string, number> = {};
      if (args.show_up_lift !== undefined) so.show_up_lift = Number(args.show_up_lift);
      if (args.marginal_cost_multiplier !== undefined) so.marginal_cost_multiplier = Number(args.marginal_cost_multiplier);
      const f = await forecast(args.budget_overrides || [], so);
      return { saved_plan: await planRows(), what_if: !!(args.budget_overrides?.length || Object.keys(so).length), forecast: f };
    }
    case "list_tasks": {
      const cond: string[] = []; const p: any[] = [];
      if (args.status) { p.push(args.status); cond.push(`status = $${p.length}`); }
      if (args.campaign_id) { p.push(args.campaign_id); cond.push(`campaign_id = $${p.length}`); }
      if (args.owner_name) { p.push(`%${args.owner_name}%`); cond.push(`owner_name ILIKE $${p.length}`); }
      return q(`SELECT * FROM tasks ${cond.length ? "WHERE " + cond.join(" AND ") : ""} ORDER BY due_date NULLS LAST, id`, p);
    }
    case "run_sql": {
      const s = guardSql(String(args.sql || ""));
      const rows = await q(`SELECT * FROM (${s}) AS _sub LIMIT 200`);
      return { purpose: args.purpose, row_count: rows.length, rows };
    }
    case "propose_task": {
      const camp = args.campaign_id ? meta.campaigns.find((c: any) => c.campaign_id === args.campaign_id) : null;
      const payload = { title: args.title, description: args.description, campaign_id: args.campaign_id || null, owner_name: args.owner_name || camp?.owner_name || null, due_date: args.due_date || null, priority: args.priority || "medium" };
      const p: Proposal = { id: "p" + (ctx.proposals.length + 1) + "-" + Date.now().toString(36), kind: "task", payload, summary: `Create task “${payload.title}”${payload.owner_name ? " · " + payload.owner_name : ""}${payload.due_date ? " · due " + payload.due_date : ""}` };
      ctx.proposals.push(p);
      return { status: "awaiting_user_confirmation", proposal: p };
    }
    case "propose_plan_change": {
      const cur = (await q("SELECT * FROM plan_2026 WHERE campaign_id=$1", [args.campaign_id]))[0];
      if (!cur) throw new Error("Unknown campaign_id " + args.campaign_id);
      const payload: any = { campaign_id: args.campaign_id, reason: args.reason };
      ["budget_inr", "status", "decision"].forEach((k) => { if (args[k] !== undefined && args[k] !== null && args[k] !== "") payload[k] = args[k]; });
      const changes = ["budget_inr", "status", "decision"].filter((k) => payload[k] !== undefined).map((k) => `${k}: ${cur[k]} → ${payload[k]}`).join(", ");
      const p: Proposal = { id: "p" + (ctx.proposals.length + 1) + "-" + Date.now().toString(36), kind: "plan_change", payload, summary: `Update 2026 plan for ${args.campaign_id}: ${changes}` };
      ctx.proposals.push(p);
      return { status: "awaiting_user_confirmation", proposal: p, current: cur };
    }
    case "get_data_limits": return { cannot_answer: DATA_LIMITS };
    default: throw new Error("Unknown tool " + name);
  }
}
