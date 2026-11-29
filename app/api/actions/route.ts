export const dynamic = "force-dynamic";
export const runtime = "nodejs";
import { handle, BadRequest } from "@/lib/http";
import { q, logChange } from "@/lib/db";
import { createTask } from "@/lib/tasks";
// Executes a copilot proposal ONLY after the user clicked Confirm in the chat.
export const POST = handle(async (req) => {
  const { proposal } = await req.json();
  if (!proposal?.kind) throw new BadRequest("proposal required");
  if (proposal.kind === "task") {
    const t = await createTask(proposal.payload, "copilot (user-confirmed)", "copilot");
    return { ok: true, message: `Task #${t.id} created: ${t.title}`, task: t };
  }
  if (proposal.kind === "plan_change") {
    const p = proposal.payload; const sets: string[] = []; const vals: any[] = [];
    for (const k of ["budget_inr", "status", "decision"]) if (p[k] !== undefined) { vals.push(k === "budget_inr" ? Math.round(Number(p[k])) : p[k]); sets.push(`${k} = $${vals.length}`); }
    if (!sets.length) throw new BadRequest("no changes in proposal");
    vals.push(p.campaign_id);
    await q(`UPDATE plan_2026 SET ${sets.join(", ")}, notes = COALESCE(notes,'') || ' | ' || $${vals.length + 1}, updated_at = now() WHERE campaign_id = $${vals.length}`, [...vals, "Copilot: " + (p.reason || "").slice(0, 200)]);
    await logChange("copilot (user-confirmed)", "plan_2026", p.campaign_id, "update", p);
    return { ok: true, message: `2026 plan updated for ${p.campaign_id}` };
  }
  throw new BadRequest("unknown proposal kind");
});
