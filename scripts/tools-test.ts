import { runTool } from "../lib/tools";
(async () => {
  const ctx = { proposals: [] as any[] };
  const show = async (n: string, a: any) => { try { const r: any = await runTool(n, a, ctx); console.log("✓", n, JSON.stringify(r).slice(0, 220)); } catch (e: any) { console.log("✗", n, e.message); } };
  await show("get_overview", { snapshot_date: "2025-03-10" });
  await show("get_campaign_metrics", { snapshot_date: "2025-04-20", campaign_id: "C05" });
  await show("get_trend", { metric: "registrations", snapshot_date: "2025-04-20" });
  await show("get_insights", { snapshot_date: "2025-04-11" });
  await show("get_plan_forecast", { budget_overrides: [{ campaign_id: "C02", budget_inr: 5000 }, { campaign_id: "C05", budget_inr: 90000 }] });
  await show("run_sql", { sql: "SELECT attributed_campaign_id, COUNT(*) n, ROUND(AVG(days_attended),2) avg_days FROM v_visitors GROUP BY 1 ORDER BY 2 DESC", purpose: "visitors by campaign" });
  await show("run_sql", { sql: "SELECT source, COUNT(*) FROM v_verified_admissions GROUP BY 1", purpose: "scanner vs manual" });
  await show("run_sql", { sql: "DELETE FROM tasks", purpose: "attack" });
  await show("run_sql", { sql: "SELECT 1; DROP TABLE tasks", purpose: "attack" });
  await show("run_sql", { sql: "WITH x AS (UPDATE tasks SET title='x' RETURNING *) SELECT * FROM x", purpose: "attack" });
  await show("propose_task", { title: "Cut Paid Social prospecting", description: "₹274/visitor", campaign_id: "C02", due_date: "2026-02-10", priority: "high" });
  await show("propose_plan_change", { campaign_id: "C05", budget_inr: 80000, decision: "scale", reason: "cheapest channel" });
  await show("get_data_limits", {});
  await show("list_tasks", { status: "todo" });
})();
