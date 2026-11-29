import { GoogleGenAI } from "@google/genai";
import { toolDeclarations, runTool, DATA_DICTIONARY, Proposal } from "./tools";
import { getMeta } from "./metrics";

export type ChatMsg = { role: "user" | "model"; text: string };

function systemPrompt(snapshot: string, eventDate: string) {
  return `You are the AI Growth Analyst & Copilot inside the CampusFest Growth Center (attendee growth, Bengaluru).
The dashboard's selected snapshot date is ${snapshot} (end of day IST). The 2025 event ran on ${eventDate}. Use that date unless the user asks for another.

RULES
1. Ground every number in a tool result from THIS conversation turn. Never use outside knowledge or invent figures. Call tools before answering any data question, even follow-ups.
2. Do the maths with tools. For anything not covered by the named tools, write a read-only query with run_sql against the clean views.
3. Separate evidence from assumption. Tag facts from tools as [Data] and model inputs or your judgement as [Assumption]. Forecast numbers are model outputs, not observations.
4. Diagnose with numbers: bottleneck stage, best/worst campaigns, what changed and when. Compare against targets in force at the snapshot.
5. Recommend concrete actions (scale / change / stop, budget moves) with the data reason and expected effect. Use get_plan_forecast with overrides to quantify a what-if.
6. Execution: when the user wants to act, or after a clear recommendation, call propose_task or propose_plan_change. These are only drafts: say the user must click Confirm. Never claim something was saved unless the user has confirmed it.
7. Uncertainty: if the data cannot answer (unique reach, causality, venue capacity, price, demographics, reasons for no-shows, anything outside the dataset), say so plainly and explain what data would be needed. Call get_data_limits when unsure.
8. Definitions: visitors = unique external people with admitted + verified check-in. Registrations = external registrations created by the snapshot. Status = latest version at the snapshot. Duplicates are already removed.
9. Be concise: lead with the answer, then 2–5 bullets of evidence, then the recommendation. Use ₹ and Indian number formatting.

DATA DICTIONARY
${DATA_DICTIONARY}`;
}

const gm = globalThis as any;
/** Models available to this API key that support generateContent, fastest-first (flash-lite, flash, then others). Cached per instance. */
export async function listModels(ai: GoogleGenAI): Promise<string[]> {
  if (gm.__gcModels && Date.now() - gm.__gcModels.at < 30 * 60 * 1000) return gm.__gcModels.list;
  const names: string[] = [];
  try {
    const pager: any = await ai.models.list({ config: { pageSize: 200 } } as any);
    for await (const m of pager) {
      const acts: string[] = m.supportedActions || [];
      const n = String(m.name || "").replace(/^models\//, "");
      if (n.startsWith("gemini") && (!acts.length || acts.includes("generateContent")) && !/embedding|tts|image|audio|live|vision|preview-tts|native/i.test(n)) names.push(n);
    }
  } catch { /* listing not allowed: fall back to defaults */ }
  const ver = (n: string) => { const m = n.match(/gemini-(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : 0; };
  const tier = (n: string) => (/flash-lite/.test(n) ? 1 : /flash/.test(n) ? 0 : 2);
  const stable = (n: string) => (/preview|exp|latest/.test(n) ? 1 : 0);
  names.sort((a, b) => tier(a) - tier(b) || ver(b) - ver(a) || stable(a) - stable(b) || a.length - b.length);
  gm.__gcModels = { at: Date.now(), list: names };
  return names;
}
async function candidateModels(ai: GoogleGenAI) {
  const listed = await listModels(ai);
  const isStable = (n: string) => !/preview|exp|omni|banana|nano/.test(n);
  const flash = listed.filter((n) => /flash/.test(n) && !/lite/.test(n) && isStable(n));
  const lite = listed.filter((n) => /flash-lite/.test(n) && isStable(n));
  // Newest Flash first (best quality), then fast Flash-Lite models (reliable under load), then older Flash.
  // Fast Flash-Lite first (reliable, ~1–2 s per step), then full Flash models. Models that recently failed are skipped for 10 min.
  const all = Array.from(new Set([process.env.GEMINI_MODEL, ...lite, ...flash.slice(0, 3), "gemini-2.5-flash-lite"].filter(Boolean))) as string[];
  const bad = gm.__gcBad || {};
  const ok = all.filter((m) => !(bad[m] && Date.now() - bad[m] < 10 * 60 * 1000));
  return ok.length ? ok : all;
}

export async function chat(messages: ChatMsg[], snapshot?: string, opts: { generate?: (req: any) => Promise<any> } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key && !opts.generate) {
    return { reply: "The copilot needs a GEMINI_API_KEY environment variable (free from Google AI Studio). Everything else in the app works without it.", proposals: [], trace: [] };
  }
  const meta = await getMeta();
  const snap = snapshot || meta.defaultDate;
  const ai = opts.generate ? null : new GoogleGenAI({ apiKey: key!, httpOptions: { timeout: 20000 } });
  // Model fallback chain built from the models this key can actually use (see listModels):
  // if a model is retired (404), overloaded (503/429) or slow (504), try the next one.
  const models = opts.generate ? ["stub"] : await candidateModels(ai!);
  let mi = 0;
  let usedModel = "";
  const attempts: { model: string; ms: number; error?: string }[] = [];
  const noThinkCfg = new Set<string>();
  const started = Date.now();
  const generate = opts.generate || (async (req: any) => {
    let lastErr: any;
    while (mi < models.length) {
      for (let attempt = 0; attempt < 1; attempt++) {
        try {
          const cfg = noThinkCfg.has(models[mi]) ? req.config : { ...req.config, thinkingConfig: { thinkingLevel: "low" } };
          const t0 = Date.now();
          let r: any;
          try { r = await ai!.models.generateContent({ ...req, config: cfg, model: models[mi] }); }
          catch (err: any) {
            attempts.push({ model: models[mi], ms: Date.now() - t0, error: String(err?.message || err).slice(0, 160) });
            if (/503|504|UNAVAILABLE|DEADLINE|404|NOT_FOUND/i.test(String(err?.message || err))) { gm.__gcBad = gm.__gcBad || {}; gm.__gcBad[models[mi]] = Date.now(); }
            throw err;
          }
          attempts.push({ model: models[mi], ms: Date.now() - t0 });
          usedModel = models[mi];
          return r;
        }
        catch (e: any) {
          lastErr = e; const msg = String(e?.message || e);
          if (/thinking/i.test(msg) && /400|INVALID_ARGUMENT/i.test(msg) && !noThinkCfg.has(models[mi])) { noThinkCfg.add(models[mi]); attempt--; continue; }
          const retryable = /503|504|UNAVAILABLE|DEADLINE|overloaded|high demand|429|RESOURCE_EXHAUSTED|timeout|aborted|500|INTERNAL/i.test(msg);
          const gone = /404|NOT_FOUND|not found|no longer available|not supported/i.test(msg);
          if (gone) break;                       // skip to next model
          if (!retryable) throw e;
          if (Date.now() - started > 40000) throw e;
          if (/504|DEADLINE|timeout/i.test(msg)) break;   // slow model: move on instead of waiting again
        }
      }
      mi++;
    }
    throw lastErr;
  });
  const model = models[0];
  const contents: any[] = messages.slice(-16).map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
  const ctx = { proposals: [] as Proposal[] };
  const trace: { name: string; args: any; ok: boolean; error?: string }[] = [];

  try {
  for (let step = 0; step < 8; step++) {
    if (Date.now() - started > 50000) return { reply: "That analysis is taking too long; please ask a narrower question (for example one campaign or one date).", proposals: ctx.proposals, trace };
    const res = await generate({
      model, contents,
      config: { systemInstruction: systemPrompt(snap, meta.eventDate), temperature: 0.2, tools: [{ functionDeclarations: toolDeclarations as any }] },
    });
    const calls = res.functionCalls;
    if (!calls || !calls.length) {
      return { reply: res.text || "I couldn't produce an answer.", proposals: ctx.proposals, trace, model: usedModel, attempts };
    }
    contents.push(res.candidates?.[0]?.content);
    const parts: any[] = [];
    for (const c of calls) {
      try {
        const out = await runTool(c.name!, c.args || {}, ctx);
        trace.push({ name: c.name!, args: c.args, ok: true });
        parts.push({ functionResponse: { name: c.name, response: { result: JSON.parse(JSON.stringify(out)) } } });
      } catch (e: any) {
        trace.push({ name: c.name!, args: c.args, ok: false, error: e.message });
        parts.push({ functionResponse: { name: c.name, response: { error: e.message } } });
      }
    }
    contents.push({ role: "user", parts });
  }
  return { reply: "I ran out of analysis steps; please narrow the question.", proposals: ctx.proposals, trace };
  } catch (e: any) {
    return { reply: "The AI model is unavailable or slow right now (Google-side). Please retry in a minute. The dashboard and all other features are unaffected.", proposals: ctx.proposals, trace, error: String(e?.message || e).slice(0, 200), attempts };
  }
}
