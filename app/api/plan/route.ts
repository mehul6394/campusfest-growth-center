export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
import { handle, BadRequest } from "@/lib/http";
import { planRows, forecast } from "@/lib/metrics";
import { q, logChange } from "@/lib/db";
export const GET = handle(async () => ({ plan: await planRows(), forecast: await forecast() }));
export const PATCH = handle(async (req) => {
  const b = await req.json();
  if (!b.campaign_id) throw new BadRequest("campaign_id required");
  const allowed = ["budget_inr", "status", "decision", "notes", "owner_name"];
  const sets: string[] = []; const p: any[] = [];
  for (const k of allowed) if (b[k] !== undefined) {
    if (k === "budget_inr" && (isNaN(Number(b[k])) || Number(b[k]) < 0)) throw new BadRequest("budget must be a non-negative number");
    if (k === "status" && !["active", "paused"].includes(b[k])) throw new BadRequest("status must be active or paused");
    if (k === "decision" && !["scale", "change", "stop"].includes(b[k])) throw new BadRequest("decision must be scale, change or stop");
    p.push(k === "budget_inr" ? Math.round(Number(b[k])) : b[k]); sets.push(`${k} = $${p.length}`);
  }
  if (!sets.length) throw new BadRequest("nothing to update");
  p.push(b.campaign_id);
  await q(`UPDATE plan_2026 SET ${sets.join(", ")}, updated_at = now() WHERE campaign_id = $${p.length}`, p);
  await logChange(b.actor || "user", "plan_2026", b.campaign_id, "update", b);
  return { plan: await planRows(), forecast: await forecast() };
});
