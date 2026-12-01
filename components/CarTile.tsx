import Link from "next/link";
import { usd, miles, carName } from "@/lib/format";
import type { InventoryCar } from "@/lib/types";

/** The whole card (photo and title) opens the vehicle page. */
export function CarTile({ car }: { car: Omit<InventoryCar, "cost"> }) {
  const actual = car.photos.find((p) => p.kind !== "representative" && !car.photoIsModel);
  const art = car.art?.status === "ready" && car.art.review === "approved" ? car.art.url : null;
  const img = car.spin[0] ?? actual?.url ?? car.photos[0]?.url ?? art;
  const isArt = !car.spin[0] && !car.photos[0] && !!art;
  return (
    <Link href={`/cars/${car.id}`} className="car-tile">
      <div className="ph">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {img && <img src={img} alt={`${carName(car)}${isArt ? " (AI-generated illustration)" : car.photoIsModel ? " (representative model photo)" : ""}`} loading="lazy" />}
        {car.status === "pending" ? <span className="pill amber">Reserved</span> : isArt ? <span className="ai-badge">AI-generated illustration</span> : car.source === "seller" ? <span className="pill go">Actual photos + findings</span> : car.photoIsModel ? <span className="pill">Representative photo</span> : null}
      </div>
      <div className="body">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "start" }}>
          <div>
            <h3>{car.year} {car.make} {car.model}</h3>
            <p className="muted small">{[car.trim, miles(car.miles), car.color].filter(Boolean).join(" · ")}</p>
          </div>
          {car.grade && <span className={`grade grade-${car.grade}`} title={`Condition grade ${car.grade}`}>{car.grade}</span>}
        </div>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="price">{usd(car.price)}</span>
          <span className="small muted">{car.source === "seller" ? (car.findings.length ? `${car.findings.length} finding${car.findings.length > 1 ? "s" : ""} with photos` : "No visible damage in photos") : "Sample condition notes"}</span>
        </div>
      </div>
    </Link>
  );
}
