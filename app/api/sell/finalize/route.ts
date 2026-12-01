import { fail, json, sellerView } from "@/lib/server";
import { finalize } from "@/lib/sell";
import { get } from "@/lib/store";
import type { Submission } from "@/lib/types";

export const maxDuration = 60;

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  const id = String(b?.submissionId ?? "");
  const sub = await get<Submission>("submissions", id);
  if (!sub) return fail("Submission not found.", 404);
  if (sub.valuation) return json(await sellerView(id));
  try {
    await finalize(id);
    return json(await sellerView(id));
  } catch (e) {
    return fail(e instanceof Error ? `We couldn't finish your report: ${e.message}` : "We couldn't finish your report.", 502);
  }
}
