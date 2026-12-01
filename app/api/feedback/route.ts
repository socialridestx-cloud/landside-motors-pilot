import { fail, json } from "@/lib/server";
import { newId, put } from "@/lib/store";

const n = (x: unknown) => Math.min(5, Math.max(1, Math.round(Number(x) || 0)));
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return fail("Empty feedback.");
  await put("feedback", { id: newId("fb_"), flow: String(b.flow ?? "").slice(0, 20), ease: n(b.ease), trust: n(b.trust), fairness: n(b.fairness), wouldUse: n(b.wouldUse), comment: String(b.comment ?? "").slice(0, 1000), createdAt: new Date().toISOString() });
  return json({ ok: true });
}
