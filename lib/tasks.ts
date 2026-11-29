import { BadRequest } from "./http";
import { q, logChange } from "./db";
export async function createTask(b: any, actor = "user", source = "manual") {
  if (!b.title || !String(b.title).trim()) throw new BadRequest("title required");
  const [t] = await q(
    "INSERT INTO tasks (title, description, campaign_id, owner_name, due_date, status, priority, source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
    [b.title, b.description || null, b.campaign_id || null, b.owner_name || null, b.due_date || null, b.status || "todo", b.priority || "medium", source]);
  await logChange(actor, "task", String(t.id), "create", b);
  return t;
}
