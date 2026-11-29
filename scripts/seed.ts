// One-time setup: creates the schema and loads the bundled RISA workbook into DATABASE_URL (or local PGlite).
// Usage:  DATABASE_URL="postgresql://..." npm run seed        (add --reset to reload the original data)
import fs from "fs"; import path from "path";
import { ready, rawQuery } from "../lib/db";
import { importWorkbook } from "../lib/importer";
(async () => {
  const t = Date.now();
  await ready();
  if (process.argv.includes("--reset")) await importWorkbook(fs.readFileSync(path.join(process.cwd(), "data", "attendee.xlsx")), "seed --reset", true);
  const [c] = await rawQuery("SELECT (SELECT COUNT(*) FROM v_external_people)::int people, (SELECT COUNT(*) FROM v_registrations)::int regs, (SELECT COUNT(DISTINCT person_id) FROM v_verified_admissions)::int visitors");
  console.log(`Database ready in ${((Date.now() - t) / 1000).toFixed(1)}s →`, c, "(expected 3625 / 2800 / 2050 on the original data)");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
