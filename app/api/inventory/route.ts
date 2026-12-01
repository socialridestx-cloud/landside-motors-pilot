import { json } from "@/lib/server";
import { list } from "@/lib/store";
import { isListed, type InventoryCar } from "@/lib/types";

export async function GET() {
  const cars = await list<InventoryCar>("inventory", isListed);
  return json(cars.map(({ cost, ...c }) => c).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
}
