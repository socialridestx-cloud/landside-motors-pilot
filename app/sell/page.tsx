import type { Metadata } from "next";
import { SellFlow } from "@/components/SellFlow";

export const metadata: Metadata = { title: "Sell your car" };

export default function SellPage() {
  return (
    <div className="wrap">
      <div className="page-head">
        <span className="eyebrow">Sell your car</span>
        <h1>See what affects your car&apos;s offer.</h1>
        <p>Pick your car, add 2–3 photos, and see the estimate with each photo finding and repair cost behind it. The photo review covers visible cosmetic condition only; we confirm everything at an in-person inspection.</p>
      </div>
      <SellFlow />
    </div>
  );
}
