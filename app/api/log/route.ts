export const dynamic = "force-dynamic";
export const runtime = "nodejs";
import { handle } from "@/lib/http";
import { q } from "@/lib/db";
export const GET = handle(async () => q("SELECT * FROM change_log ORDER BY id DESC LIMIT 100"));
