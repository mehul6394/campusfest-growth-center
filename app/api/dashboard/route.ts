export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
import { handle, isDate } from "@/lib/http";
import { overview, campaignStats, insights, trend, getMeta } from "@/lib/metrics";
export const GET = handle(async (req) => {
  const meta = await getMeta();
  const d = new URL(req.url).searchParams.get("date");
  const date = isDate(d) ? d! : meta.defaultDate;
  const [ov, camps, ins, regs, spend, ident] = await Promise.all([
    overview(date), campaignStats(date), insights(date), trend(date, "registrations"), trend(date, "spend"), trend(date, "identified"),
  ]);
  return { overview: ov, campaigns: camps, unattributedVisitors: (camps as any).unattributedVisitors, blendedCostPerRegistration: (camps as any).blendedCostPerRegistration, insights: ins, trends: { registrations: regs, spend, identified: ident } };
});
