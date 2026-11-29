export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
import fs from "fs"; import path from "path";
import { handle } from "@/lib/http";
import { ready } from "@/lib/db";
import { importWorkbook } from "@/lib/importer";
export const POST = handle(async (req) => {
  await ready();
  const b = await req.json().catch(() => ({}));
  const buf = fs.readFileSync(path.join(process.cwd(), "data", "attendee.xlsx"));
  return { ok: true, imported: await importWorkbook(buf, "reset to original dataset", !!b.resetApp) };
});
