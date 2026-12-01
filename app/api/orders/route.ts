import { z } from "zod/v4";
import { fail, json } from "@/lib/server";
import { get, newId, put, update } from "@/lib/store";
import type { InventoryCar, Order } from "@/lib/types";

const Body = z.object({ inventoryId: z.string(), name: z.string().min(2).max(80), email: z.string().email().max(120) });

export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return fail("Enter your name and a valid email.");
  const car = await get<InventoryCar>("inventory", p.data.inventoryId);
  if (!car) return fail("Car not found.", 404);
  if (car.status !== "available") return fail("Sorry, this car was just reserved by someone else.", 409);
  const order: Order = { id: newId("r_"), inventoryId: car.id, name: p.data.name, email: p.data.email, deposit: 500, status: "reserved", createdAt: new Date().toISOString() };
  await put("orders", order);
  await update<InventoryCar>("inventory", car.id, { status: "pending" });
  return json({ orderId: order.id, deposit: order.deposit });
}
