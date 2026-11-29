import { chat } from "../lib/copilot";
(async () => {
  let step = 0; const seen: any[] = [];
  const fake = async (req: any) => {
    seen.push(JSON.parse(JSON.stringify(req.contents)));
    step++;
    if (step === 1) return { functionCalls: [{ name: "get_overview", args: { snapshot_date: "2025-04-20" } }, { name: "get_campaign_metrics", args: { snapshot_date: "2025-04-20" } }], candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "get_overview" } }, { functionCall: { name: "get_campaign_metrics" } }] } }] };
    if (step === 2) return { functionCalls: [{ name: "propose_task", args: { title: "Cut Paid Social prospecting", description: "₹274/visitor vs ₹69 referrals", campaign_id: "C02" } }], candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "propose_task" } }] } }] };
    return { text: "Visitors 2,050 [Data]. Proposed a task; click Confirm.", functionCalls: undefined };
  };
  const r = await chat([{ role: "user", text: "How are we doing?" }], "2025-04-20", { generate: fake });
  console.log("reply:", r.reply);
  console.log("trace:", r.trace.map((t: any) => `${t.name}:${t.ok}`).join(", "));
  console.log("proposals:", r.proposals.map((p: any) => p.summary));
  const last = seen[seen.length - 1];
  console.log("turns sent on final call:", last.length, "roles:", last.map((c: any) => c.role).join(","));
  const fr = last[2].parts.map((p: any) => p.functionResponse.name + ":" + Object.keys(p.functionResponse.response)[0]);
  console.log("function responses:", fr.join(", "), "| overview visitors in payload:", last[2].parts[0].functionResponse.response.result.counts.visitors);
})();
