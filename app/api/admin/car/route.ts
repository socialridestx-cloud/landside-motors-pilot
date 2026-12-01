// Team-only read of one inventory record (status and art pipeline state), for checks and scripts.
import { isAdmin } from "@/lib/admin";
import { fail, json } from "@/lib/server";
import { get } from "@/lib/store";
import type { InventoryCar } from "@/lib/types";

export async function GET(req: Request) {
  if (!(await isAdmin())) return fail("Admin only.", 401);
  const car = await get<InventoryCar>("inventory", new URL(req.url).searchParams.get("id") ?? "");
  if (!car) return fail("Car not found.", 404);
  return json({ id: car.id, status: car.status, art: car.art ?? null, photos: car.photos.length, spin: car.spin.length, findings: car.findings.length });
}
