import type { Metadata } from "next";
import { VinCheck } from "@/components/VinCheck";

export const metadata: Metadata = { title: "Free VIN check" };

export default function VinPage() {
  return (
    <div className="wrap">
      <div className="page-head">
        <span className="eyebrow">Free VIN check</span>
        <h1>Decode any VIN. See its recalls.</h1>
        <p>Straight from NHTSA&apos;s public databases: year, make, model, trim, engine and drivetrain, plus model-year safety recalls and a rough market range.</p>
      </div>
      <VinCheck />
    </div>
  );
}
