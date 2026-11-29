export const dynamic = "force-dynamic";
export const runtime = "nodejs";
import { GoogleGenAI } from "@google/genai";
import { handle } from "@/lib/http";
import { listModels } from "@/lib/copilot";
// Diagnostic: which Gemini models this deployment's key can use, in the order the copilot will try them.
export const GET = handle(async () => {
  if (!process.env.GEMINI_API_KEY) return { configured: false, models: [] };
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return { configured: true, preferred: process.env.GEMINI_MODEL || null, models: await listModels(ai) };
});
