export const dynamic = "force-dynamic";
export const runtime = "nodejs";
import { handle } from "@/lib/http";
import { createTask } from "@/lib/tasks";
import { q } from "@/lib/db";
export const GET = handle(async () => q("SELECT t.*, c.campaign_name FROM tasks t LEFT JOIN campaigns c ON c.campaign_id=t.campaign_id ORDER BY CASE t.status WHEN 'done' THEN 1 ELSE 0 END, t.due_date NULLS LAST, t.id"));
export const POST = handle(async (req) => createTask(await req.json()));
