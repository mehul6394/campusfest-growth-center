import fs from "fs";
import path from "path";

type Row = Record<string, any>;
type Executor = { query: (text: string, params?: any[]) => Promise<{ rows: Row[] }>; exec: (sql: string) => Promise<void> };

const g = globalThis as any;

async function makeExecutor(): Promise<Executor> {
  // DATABASE_URL (manual setup) or POSTGRES_URL* (set automatically by the Vercel ↔ Supabase integration)
  const raw = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_URL_NON_POOLING;
  let url = raw;
  if (raw) {
    // Strip query params (sslmode, supa, pgbouncer…): node-postgres would treat sslmode=require as strict verification
    // and Supabase's pooler rejects unknown startup params. SSL is configured explicitly below instead.
    try { const u = new URL(raw); u.search = ""; url = u.toString(); } catch {}
  }
  if (url) {
    const { Pool, types } = await import("pg");
    // Return timestamps/dates as plain strings (source data is IST wall-clock time, stored without timezone).
    types.setTypeParser(1114, (v: string) => v);
    types.setTypeParser(1082, (v: string) => v);
    types.setTypeParser(20, (v: string) => Number(v));
    types.setTypeParser(1700, (v: string) => Number(v));
    const pool = new Pool({ connectionString: url, ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: false }, max: 3 });
    return {
      query: async (text, params) => pool.query(text, params),
      exec: async (sql) => { await pool.query(sql); },
    };
  }
  if (process.env.VERCEL) throw new Error("No database configured. Connect Supabase (Vercel → Storage → Supabase) or set DATABASE_URL in Vercel → Settings → Environment Variables, then redeploy.");
  const { PGlite, types } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR || path.join(process.cwd(), ".pglite");
  const db = new PGlite(dir, {
    parsers: {
      [types.TIMESTAMP]: (v: string) => v, [types.DATE]: (v: string) => v,
      [types.INT8]: (v: string) => Number(v), [types.NUMERIC]: (v: string) => Number(v),
    },
  });
  return {
    query: async (text, params) => { const r = await db.query(text, params); return { rows: r.rows as Row[] }; },
    exec: async (sql) => { await db.exec(sql); },
  };
}

async function executor(): Promise<Executor> {
  if (!g.__gcExec) g.__gcExec = makeExecutor();
  return g.__gcExec;
}

let readyPromise: Promise<void> | null = null;
export async function ready() {
  if (!g.__gcReady) {
    g.__gcReady = (async () => {
      const ex = await executor();
      const schemaPath = path.join(process.cwd(), "lib", "schema.sql");
      await ex.exec(fs.readFileSync(schemaPath, "utf8"));
      const { rows } = await ex.query("SELECT COUNT(*)::int AS n FROM campaigns");
      if (!rows[0].n) {
        const { importWorkbook } = await import("./importer");
        await importWorkbook(fs.readFileSync(path.join(process.cwd(), "data", "attendee.xlsx")), "seed");
      }
    })().catch((e) => { g.__gcReady = null; throw e; });
  }
  return g.__gcReady;
}

export async function q<T = Row>(text: string, params: any[] = []): Promise<T[]> {
  await ready();
  const ex = await executor();
  return (await ex.query(text, params)).rows as T[];
}

/** Raw access without the ready() guard (used by the importer while seeding). */
export async function rawQuery(text: string, params: any[] = []) {
  const ex = await executor();
  return (await ex.query(text, params)).rows;
}
export async function rawExec(sql: string) {
  const ex = await executor();
  await ex.exec(sql);
}

export async function refreshClean() {
  for (const v of ["v_people", "v_registrations", "v_registration_history", "v_checkins", "v_daily_marketing", "v_interactions"])
    await rawExec(`REFRESH MATERIALIZED VIEW ${v}`);
  try { await rawExec("ANALYZE"); } catch {}
}

export async function logChange(actor: string, entity: string, entityId: string, action: string, detail: any) {
  await q("INSERT INTO change_log (actor, entity, entity_id, action, detail) VALUES ($1,$2,$3,$4,$5)", [
    actor, entity, entityId, action, JSON.stringify(detail),
  ]);
}
