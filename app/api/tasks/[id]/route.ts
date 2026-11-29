export const dynamic = "force-dynamic";
export const runtime = "nodejs";
import { handle, BadRequest } from "@/lib/http";
import { q, logChange } from "@/lib/db";
export const PATCH = handle(async (req, ctx) => {
  const id = Number(ctx.params.id); const b = await req.json();
  const allowed = ["title", "description", "campaign_id", "owner_name", "due_date", "status", "priority"];
  const sets: string[] = []; const p: any[] = [];
  for (const k of allowed) if (b[k] !== undefined) { p.push(b[k] === "" ? null : b[k]); sets.push(`${k} = $${p.length}`); }
  if (!sets.length) throw new BadRequest("nothing to update");
  p.push(id);
  const [t] = await q(`UPDATE tasks SET ${sets.join(", ")}, updated_at = now() WHERE id = $${p.length} RETURNING *`, p);
  await logChange("user", "task", String(id), "update", b);
  return t;
});
export const DELETE = handle(async (_req, ctx) => {
  const id = Number(ctx.params.id);
  await q("DELETE FROM tasks WHERE id = $1", [id]);
  await logChange("user", "task", String(id), "delete", {});
  return { ok: true };
});
