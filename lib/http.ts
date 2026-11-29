import { NextResponse } from "next/server";
export const ok = (data: any, status = 200) => NextResponse.json(data, { status });
export function handle(fn: (req: Request, ctx?: any) => Promise<any>) {
  return async (req: Request, ctx?: any) => {
    try { return ok(await fn(req, ctx)); }
    catch (e: any) { console.error(e); return ok({ error: e?.message || "Server error" }, e?.status || 500); }
  };
}
export class BadRequest extends Error { status = 400; }
export const isDate = (s: any) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
