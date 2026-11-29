export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
import { handle, BadRequest } from "@/lib/http";
import { ready } from "@/lib/db";
import { importWorkbook } from "@/lib/importer";
export const POST = handle(async (req) => {
  await ready();
  const form = await req.formData();
  const f = form.get("file") as File | null;
  if (!f) throw new BadRequest("file required");
  const buf = Buffer.from(await f.arrayBuffer());
  return { ok: true, imported: await importWorkbook(buf, "user upload: " + f.name, form.get("resetApp") === "true") };
});
