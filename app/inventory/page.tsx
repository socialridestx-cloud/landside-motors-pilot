import type { Metadata } from "next";
import { list } from "@/lib/store";
import { isListed, type InventoryCar } from "@/lib/types";
import { InventoryBrowser } from "@/components/InventoryBrowser";

export const metadata: Metadata = { title: "Inventory" };
export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const cars = (await list<InventoryCar>("inventory", isListed)).map(({ cost, ...c }) => c).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <div className="wrap">
      <div className="page-head">
        <span className="eyebrow">Inventory</span>
        <h1>Browse cars</h1>
        <p>Cars bought through the Sell flow show the actual photos and each visible finding, approved by our team. Starter cars use labeled representative photos and sample condition notes.</p>
      </div>
      <InventoryBrowser cars={cars} />
    </div>
  );
}
