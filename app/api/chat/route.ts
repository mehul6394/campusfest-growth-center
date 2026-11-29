export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
import { handle, BadRequest } from "@/lib/http";
import { chat } from "@/lib/copilot";
export const POST = handle(async (req) => {
  const b = await req.json();
  if (!Array.isArray(b.messages) || !b.messages.length) throw new BadRequest("messages required");
  return chat(b.messages, b.snapshot_date);
});
