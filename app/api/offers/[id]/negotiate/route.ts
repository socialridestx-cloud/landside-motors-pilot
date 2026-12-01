import { checkLimits, fail, json, sellerView } from "@/lib/server";
import { negotiate } from "@/lib/ai/negotiate";
import { get } from "@/lib/store";
import type { Offer } from "@/lib/types";

export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await req.json().catch(() => null);
  const message = String(b?.message ?? "").trim();
  if (!message) return fail("Type a message first.");
  const limit = await checkLimits(req, "nego");
  if (limit) return fail(limit, 429);
  try {
    const r = await negotiate(id, message);
    const offer = await get<Offer>("offers", id);
    return json({ ...r, view: await sellerView(offer!.submissionId) });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Something went wrong.", 409);
  }
}
