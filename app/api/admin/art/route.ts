// Team review of the AI model-preview art: approve, reject, or regenerate.
import { after } from "next/server";
import { z } from "zod/v4";
import { isAdmin } from "@/lib/admin";
import { fail, json } from "@/lib/server";
import { get, update } from "@/lib/store";
import { generateArt, queueArt } from "@/lib/art";
import type { InventoryCar } from "@/lib/types";

export const maxDuration = 60;
const Body = z.object({ carId: z.string().max(40), action: z.enum(["approve", "reject", "regenerate"]), reason: z.string().max(200).optional() });

export async function POST(req: Request) {
  if (!(await isAdmin())) return fail("Admin only.", 401);
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return fail("Pick a car and an action.");
  const car = await get<InventoryCar>("inventory", p.data.carId);
  if (!car) return fail("Car not found.", 404);
  if (p.data.action === "regenerate") {
    await update<InventoryCar>("inventory", car.id, { art: car.art ? { ...car.art, status: "queued", review: "pending", url: null, error: null } : null });
    await queueArt(car.id);
    after(() => generateArt(car.id, { force: true }).catch(() => undefined));
    return json({ ok: true, status: "queued" });
  }
  if (!car.art || car.art.status !== "ready") return fail("There's no finished illustration to review yet.", 409);
  const art = { ...car.art, review: p.data.action === "approve" ? ("approved" as const) : ("rejected" as const), error: p.data.action === "reject" ? `Rejected: ${p.data.reason || "doesn't match the car (generation, body style, trim or color)"}` : null, updatedAt: new Date().toISOString() };
  await update<InventoryCar>("inventory", car.id, { art });
  return json({ ok: true, art });
}
