export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
import { handle } from "@/lib/http";
import { getMeta, getSettings } from "@/lib/metrics";
export const GET = handle(async () => ({ ...(await getMeta()), settings: await getSettings() }));
