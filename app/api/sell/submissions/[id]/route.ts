// "Delete my photos and data": removes everything a seller gave us for a car we didn't buy.
// The report link is the seller's key (same as viewing it); bought cars are kept as a business record.
import { z } from "zod/v4";
import { fail, json } from "@/lib/server";
import { del, deletePhoto, get, list, update } from "@/lib/store";
import type { NegotiationTurn, Photo, Submission } from "@/lib/types";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sub = await get<Submission>("submissions", id);
  if (!sub) return fail("Nothing to delete: this report doesn't exist.", 404);
  if (sub.inventoryId) return fail("We bought this car, so its record is kept. Ask our team to remove your photos.", 409);
  const photos = await list<Photo>("photos", (p) => p.submissionId === id);
  await Promise.all(photos.map(async (p) => { await deletePhoto(p.path); await del("photos", p.id); }));
  if (sub.offerId) {
    const turns = await list<NegotiationTurn>("turns", (t) => t.offerId === sub.offerId);
    await Promise.all(turns.map((t) => del("turns", t.id)));
    await del("offers", sub.offerId);
  }
  await del("submissions", id);
  return json({ ok: true, deleted: { photos: photos.length } });
}

/** Optional email, asked for after the result (never before). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = z.object({ email: z.string().email().max(120) }).safeParse(await req.json().catch(() => null));
  if (!p.success) return fail("Enter a valid email address.");
  const sub = await get<Submission>("submissions", id);
  if (!sub) return fail("Report not found.", 404);
  await update<Submission>("submissions", id, { contactEmail: p.data.email });
  return json({ ok: true });
}
