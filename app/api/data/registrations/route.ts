export const dynamic = "force-dynamic";
export const runtime = "nodejs";
import { handle, BadRequest } from "@/lib/http";
import { q, logChange, refreshClean } from "@/lib/db";
const STATUSES = ["interested", "confirmed", "cancelled", "waitlisted"];
const tsOk = (s: any) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/.test(s);
export const GET = handle(async (req) => {
  const s = new URL(req.url).searchParams.get("search") || "";
  return q(`SELECT r.registration_id, r.person_id, p.person_name, r.campaign_id, r.registered_at, ls.status, ls.effective_at AS status_at,
      EXISTS (SELECT 1 FROM v_verified_admissions a WHERE a.person_id = r.person_id) AS attended
    FROM v_registrations r JOIN v_people p ON p.person_id=r.person_id LEFT JOIN v_registration_latest_status ls ON ls.registration_id=r.registration_id
    WHERE ($1 = '' OR p.person_name ILIKE '%'||$1||'%' OR r.registration_id ILIKE $1 || '%' OR r.person_id ILIKE $1 || '%' OR ls.status = $1)
    ORDER BY r.registered_at DESC LIMIT 60`, [s.trim()]);
});
// action = "status": add a new status version | "new": create a new external person + registration
export const POST = handle(async (req) => {
  const b = await req.json();
  if (b.action === "status") {
    if (!b.registration_id || !STATUSES.includes(b.status) || !tsOk(b.effective_at)) throw new BadRequest("registration_id, valid status and effective_at (YYYY-MM-DD HH:MM) required");
    const r = (await q("SELECT * FROM v_registrations WHERE registration_id=$1", [b.registration_id]))[0];
    if (!r) throw new BadRequest("unknown registration_id (must belong to an external person)");
    const hid = "RH-U" + Date.now().toString(36);
    await q("INSERT INTO registration_history (history_id, registration_id, person_id, campaign_id, effective_at, status) VALUES ($1,$2,$3,$4,$5,$6)",
      [hid, r.registration_id, r.person_id, r.campaign_id, b.effective_at, b.status]);
    await refreshClean();
    await logChange("user", "registration_history", r.registration_id, "status_change", b);
    return { ok: true, history_id: hid };
  }
  if (b.action === "new") {
    if (!b.person_name || !b.campaign_id || !tsOk(b.registered_at)) throw new BadRequest("person_name, campaign_id and registered_at required");
    const st = STATUSES.includes(b.status) ? b.status : "confirmed";
    const k = Date.now().toString(36).toUpperCase();
    const pid = "EU" + k, rid = "RU" + k;
    await q("INSERT INTO people (person_id, person_name, person_type, first_seen_at, first_touch_source, first_campaign_id) VALUES ($1,$2,'external',$3,'campaign',$4)", [pid, b.person_name, b.registered_at, b.campaign_id]);
    await q("INSERT INTO registrations (registration_id, person_id, campaign_id, registered_at) VALUES ($1,$2,$3,$4)", [rid, pid, b.campaign_id, b.registered_at]);
    await q("INSERT INTO registration_history (history_id, registration_id, person_id, campaign_id, effective_at, status) VALUES ($1,$2,$3,$4,$5,$6)", ["RH-U" + k, rid, pid, b.campaign_id, b.registered_at, st]);
    await refreshClean();
    await logChange("user", "registration", rid, "create", b);
    return { ok: true, person_id: pid, registration_id: rid };
  }
  throw new BadRequest("action must be status or new");
});
