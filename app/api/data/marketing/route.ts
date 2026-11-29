export const dynamic = "force-dynamic";
export const runtime = "nodejs";
import { handle, BadRequest, isDate } from "@/lib/http";
import { q, logChange, refreshClean } from "@/lib/db";
const NUM = ["marketing_spend_inr", "impressions", "clicks", "landing_page_sessions", "registration_starts", "reported_reach"];
export const GET = handle(async (req) => {
  const u = new URL(req.url).searchParams; const p: any[] = []; const c: string[] = [];
  if (u.get("campaign_id")) { p.push(u.get("campaign_id")); c.push(`campaign_id = $${p.length}`); }
  if (u.get("only_spend") === "true") c.push("marketing_spend_inr <> 0");
  return q(`SELECT * FROM v_daily_marketing ${c.length ? "WHERE " + c.join(" AND ") : ""} ORDER BY activity_date DESC, campaign_id LIMIT 400`, p);
});
export const PATCH = handle(async (req) => {
  const b = await req.json();
  if (!b.activity_id) throw new BadRequest("activity_id required");
  const sets: string[] = []; const p: any[] = [];
  for (const k of NUM) if (b[k] !== undefined) { if (isNaN(Number(b[k]))) throw new BadRequest(k + " must be a number"); p.push(Math.round(Number(b[k]))); sets.push(`${k} = $${p.length}`); }
  if (!sets.length) throw new BadRequest("nothing to update");
  p.push(b.activity_id);
  const before = (await q("SELECT * FROM v_daily_marketing WHERE activity_id = $1", [b.activity_id]))[0];
  if (!before) throw new BadRequest("unknown activity_id");
  await q(`UPDATE daily_marketing SET ${sets.join(", ")} WHERE activity_id = $${p.length}`, p); // updates every import copy consistently
  await refreshClean();
  await logChange("user", "daily_marketing", b.activity_id, "update", { before, after: b });
  return { ok: true };
});
export const POST = handle(async (req) => {
  const b = await req.json();
  if (!b.campaign_id || !isDate(b.activity_date)) throw new BadRequest("campaign_id and activity_date (YYYY-MM-DD) required");
  const id = `AD-${b.campaign_id}-U${Date.now().toString(36)}`;
  const owner = (await q("SELECT owner_name FROM campaigns WHERE campaign_id=$1", [b.campaign_id]))[0];
  if (!owner) throw new BadRequest("unknown campaign_id");
  await q(`INSERT INTO daily_marketing (activity_id, campaign_id, activity_date, impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr, platform, owner_name)
           VALUES ($1,$2,$3,$4,$5,0,$6,$7,$8,'manual entry',$9)`,
    [id, b.campaign_id, b.activity_date, Number(b.impressions || 0), Number(b.clicks || 0), Number(b.landing_page_sessions || 0), Number(b.registration_starts || 0), Math.round(Number(b.marketing_spend_inr || 0)), owner.owner_name]);
  await refreshClean();
  await logChange("user", "daily_marketing", id, "create", b);
  return { ok: true, activity_id: id };
});
