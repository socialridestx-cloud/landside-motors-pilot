// Team approval: a car stays in "review" (not public) until someone on the team lists it.
// Approving also queues one AI "model preview" illustration, generated after the response.
import { after } from "next/server";
import { isAdmin } from "@/lib/admin";
import { fail, json } from "@/lib/server";
import { del, get, update } from "@/lib/store";
import { generateArt, queueArt } from "@/lib/art";
import type { InventoryCar } from "@/lib/types";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!(await isAdmin())) return fail("Admin only.", 401);
  const b = await req.json().catch(() => null);
  const car = await get<InventoryCar>("inventory", String(b?.carId ?? ""));
  if (!car || car.status !== "review") return fail("No car waiting for review with that id.", 404);
  if (b?.reject) {
    await del("inventory", car.id); // never listed; the seller's deal record stays
    return json({ ok: true, status: "removed" });
  }
  await update<InventoryCar>("inventory", car.id, { status: "available" });
  const art = await queueArt(car.id);
  after(() => generateArt(car.id).catch(() => undefined));
  return json({ ok: true, status: "available", art });
}
