export const dynamic = "force-dynamic";
export const runtime = "nodejs";
import { handle, BadRequest } from "@/lib/http";
import { q, logChange, refreshClean } from "@/lib/db";
export const GET = handle(async () => q(`SELECT c.*, p.person_name, p.person_type FROM v_checkins c LEFT JOIN v_people p ON p.person_id=c.person_id ORDER BY c.occurred_at DESC LIMIT 60`));
export const POST = handle(async (req) => {
  const b = await req.json();
  if (!b.person_id || !b.occurred_at) throw new BadRequest("person_id and occurred_at required");
  if (!["admitted", "denied", "pending"].includes(b.result) || !["verified", "unverified"].includes(b.verification)) throw new BadRequest("invalid result/verification");
  const p = (await q("SELECT * FROM v_people WHERE person_id=$1", [b.person_id]))[0];
  if (!p) throw new BadRequest("unknown person_id");
  const reg = (await q("SELECT * FROM v_registrations WHERE person_id=$1 ORDER BY registered_at LIMIT 1", [b.person_id]))[0];
  const id = "CHK-U" + Date.now().toString(36);
  await q("INSERT INTO checkins (event_id, person_id, registration_id, campaign_id, occurred_at, result, verification, source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
    [id, b.person_id, reg?.registration_id || null, reg?.campaign_id || p.first_campaign_id || null, b.occurred_at, b.result, b.verification, b.source || "manual"]);
  await refreshClean();
  await logChange("user", "checkin", id, "create", b);
  return { ok: true, event_id: id, counted: p.person_type === "external" && b.result === "admitted" && b.verification === "verified" };
});
