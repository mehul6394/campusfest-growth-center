export const dynamic = "force-dynamic";
export const runtime = "nodejs";
import { handle, BadRequest } from "@/lib/http";
import { q, logChange } from "@/lib/db";
import { getSettings } from "@/lib/metrics";
export const GET = handle(async () => getSettings());
export const PATCH = handle(async (req) => {
  const b = await req.json();
  for (const [k, v] of Object.entries(b)) {
    if (isNaN(Number(v))) throw new BadRequest(`${k} must be numeric`);
    await q("UPDATE settings SET value = $1 WHERE key = $2", [String(v), k]);
  }
  await logChange("user", "settings", "assumptions", "update", b);
  return getSettings();
});
