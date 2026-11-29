import { overview, campaignStats, forecast, insights, trend } from "../lib/metrics";
(async () => {
  const t0 = Date.now();
  const ov = await overview("2025-04-20");
  console.log("overview", JSON.stringify(ov.counts), ov.attainment, ov.rates);
  const cs = await campaignStats("2025-04-20");
  console.table(cs.map((c) => ({ id: c.campaign_id, spend: c.spend, idn: c.identified, reg: c.registrations, vis: c.visitors, show: c.show_rate, cpv: c.cost_per_visitor, oo: c.opted_out, flag: c.flag })));
  console.log("unattributed", (cs as any).unattributedVisitors);
  const mid = await overview("2025-03-10");
  console.log("mid-season", mid.counts.identified, mid.counts.registrations, mid.targets.version, mid.pacing);
  const f = await forecast();
  console.log("forecast", f.totals, f.stretch_components);
  console.table(f.lines.map((l: any) => ({ id: l.campaign_id, b: l.budget_inr, idn: l.identified, reg: l.registrations, vis: l.visitors })));
  console.log((await insights("2025-04-20")).map((i) => i.title));
  console.log((await trend("2025-04-20", "registrations")).slice(4, 8));
  console.log("ms", Date.now() - t0);
})().catch((e) => { console.error(e); process.exit(1); });
