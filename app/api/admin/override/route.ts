import { isAdmin } from "@/lib/admin";
import { fail, json } from "@/lib/server";
import { get, newId, put, update } from "@/lib/store";
import type { NegotiationTurn, Offer } from "@/lib/types";

export async function POST(req: Request) {
  if (!(await isAdmin())) return fail("Admin only.", 401);
  const b = await req.json().catch(() => null);
  const offer = await get<Offer>("offers", String(b?.offerId ?? ""));
  const amount = Math.round(Number(b?.amount));
  if (!offer || !Number.isFinite(amount) || amount < 500) return fail("Pick an offer and a valid amount.");
  await update<Offer>("offers", offer.id, { amount, ceiling: Math.max(offer.ceiling, amount), status: offer.status === "escalated" ? "countered" : offer.status });
  await put<NegotiationTurn>("turns", { id: newId("t_"), offerId: offer.id, round: offer.round, role: "system", message: `A team member updated the offer to $${amount.toLocaleString("en-US")}.`, createdAt: new Date().toISOString() });
  return json({ ok: true });
}
