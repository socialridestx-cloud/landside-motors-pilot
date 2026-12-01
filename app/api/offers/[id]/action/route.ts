import { fail, json, sellerView } from "@/lib/server";
import { acceptToInventory } from "@/lib/sell";
import { get, newId, put, update } from "@/lib/store";
import type { NegotiationTurn, Offer, Submission } from "@/lib/types";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await req.json().catch(() => null);
  const offer = await get<Offer>("offers", id);
  if (!offer) return fail("Offer not found.", 404);
  if (["accepted", "declined", "expired"].includes(offer.status)) return fail(`This offer is already ${offer.status}.`, 409);
  if (new Date(offer.expiresAt) < new Date()) {
    await update<Offer>("offers", id, { status: "expired" });
    return fail("This offer has expired.", 409);
  }
  const sub = (await get<Submission>("submissions", offer.submissionId))!;
  if (b?.action === "accept") {
    await update<Offer>("offers", id, { status: "accepted", acceptedAmount: offer.amount });
    await put<NegotiationTurn>("turns", { id: newId("t_"), offerId: id, round: offer.round, role: "system", message: `Seller accepted $${offer.amount.toLocaleString("en-US")}.`, createdAt: new Date().toISOString() });
    await acceptToInventory(sub, offer.amount);
  } else if (b?.action === "decline") {
    await update<Offer>("offers", id, { status: "declined", declineReason: String(b?.reason ?? "").slice(0, 300) || null });
  } else if (b?.action === "human") {
    await update<Offer>("offers", id, { status: "escalated" });
    await put<NegotiationTurn>("turns", { id: newId("t_"), offerId: id, round: offer.round, role: "system", message: "Seller asked to talk to a person. A team member will follow up.", createdAt: new Date().toISOString() });
  } else return fail("Unknown action.");
  return json(await sellerView(sub.id));
}
