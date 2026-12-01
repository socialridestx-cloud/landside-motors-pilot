import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { get } from "@/lib/store";
import { isListed, type InventoryCar } from "@/lib/types";
import { isAdmin } from "@/lib/admin";
import { usd, miles, cap, carName, human } from "@/lib/format";
import { CarGallery } from "@/components/CarGallery";
import { PhotoPins } from "@/components/PhotoPins";
import { BuyBox, PaymentCalc } from "@/components/BuyBox";
import { publishedAssumptions } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const car = await get<InventoryCar>("inventory", (await params).id);
  return { title: car && car.status !== "review" ? `${carName(car)} · ${usd(car.price)}` : "Car not found" };
}

export default async function CarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await get<InventoryCar>("inventory", id);
  const admin = await isAdmin();
  if (!c || (!isListed(c) && c.status !== "sold" && !admin)) notFound();
  const { cost, ...car } = c;
  void cost;
  const seller = car.source === "seller";
  const sample = car.comps.some((x) => x.isSample);
  const photosForPins = Object.entries(car.findingPhotos).map(([pid, url]) => ({ id: pid, url, angle: car.photos.find((p) => p.url === url)?.angle ?? "photo" }));
  const notes = car.findings;

  return (
    <div className="wrap">
      <div className="page-head" style={{ paddingBottom: 16 }}>
        <Link href="/inventory" className="small muted">← All cars</Link>
        {car.status === "review" && <div className="notice warn small">Team preview: this car is waiting for approval and is not public.</div>}
        <div className="row" style={{ alignItems: "center" }}>
          <h1>{carName(car)}</h1>
          {car.grade && <span className={`grade grade-${car.grade}`} title="Condition grade">{car.grade}</span>}
          <span className="spacer" />
          <span className="offer-amount num" style={{ fontSize: 40 }}>{usd(car.price)}</span>
        </div>
        <p>{[car.trim, miles(car.miles), car.color && cap(car.color), car.drive].filter(Boolean).join(" · ")}</p>
      </div>

      <div className="detail">
        <CarGallery car={car} />
        <aside className="buy-box">
          <div className="card stack">
            <span className="eyebrow">Condition summary</span>
            {seller ? (
              <>
                <p className="small">{notes.length ? `${notes.length} finding${notes.length > 1 ? "s" : ""} from the AI review of the seller's photos:` : "No visible damage in the seller's photos."}</p>
                {notes.length > 0 && <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{notes.map((f) => <li key={f.id}><a href={`#finding-${f.id}`}>{cap(human(f.damageType))}, {human(f.panel)}</a>{f.verifyInPerson ? " (needs inspection)" : ""}</li>)}</ul>}
                <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>{car.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
                {notes.length > 0 && <p className="small" style={{ color: "var(--amber)" }}>The photos show the car as we bought it. The price assumes these repairs are done before delivery (demo assumption); ask to see the car after repair.</p>}
              </>
            ) : (
              <>
                <p className="small">Starter-inventory car. <b>Sample condition notes (demo data)</b>: {notes.length ? notes.map((f) => `${f.description.replace(/\.$/, "")}`).join("; ") : "none"}. No inspection report or photos of this exact car.</p>
              </>
            )}
            <p className="small muted">Photo reviews cover visible cosmetic condition only. Mechanical condition isn&apos;t covered.</p>
            <BuyBox car={car} />
          </div>
        </aside>
      </div>

      {seller && (
        <section className="card stack" style={{ marginTop: 24 }}>
          <span className="eyebrow">Condition report</span>
          <p className="muted small">Each finding is shown on the seller&apos;s photo it came from. Approved by our team before listing.</p>
          <PhotoPins photos={photosForPins} findings={car.findings} />
        </section>
      )}

      <section className="split" style={{ marginTop: 24, alignItems: "start" }}>
        <div className="card stack">
          <span className="eyebrow">Specs</span>
          <dl className="specs">
            <div><dt>Year</dt><dd>{car.year}</dd></div>
            <div><dt>Make / model</dt><dd>{car.make} {car.model}</dd></div>
            <div><dt>Trim</dt><dd>{car.trim ?? "—"}</dd></div>
            <div><dt>Body</dt><dd>{car.body || "—"}</dd></div>
            <div><dt>Engine</dt><dd>{car.engine ?? "—"}</dd></div>
            <div><dt>Drive</dt><dd>{car.drive ?? "—"}</dd></div>
            <div><dt>Mileage</dt><dd>{miles(car.miles)}</dd></div>
            <div><dt>VIN</dt><dd className="mono small">{car.vin ? `${car.vin.slice(0, 11)}••••••` : "On request"}</dd></div>
          </dl>
        </div>
        <div className="card stack">
          <span className="eyebrow">Model-year recalls (NHTSA)</span>
          {car.recalls.length === 0 ? <p className="muted small">None listed for this make, model and year.</p> : car.recalls.slice(0, 5).map((r) => <div key={r.campaign} className="panel small"><b>{cap(r.component.toLowerCase())}</b> <span className="muted">· campaign {r.campaign}</span></div>)}
          <p className="small muted">These apply to the model year, not necessarily this car, and may already be repaired. Open recalls on the exact VIN are not checked in this demo; check at <a href="https://www.nhtsa.gov/recalls" target="_blank" rel="noreferrer">nhtsa.gov/recalls</a>.</p>
        </div>
      </section>

      <section className="split" style={{ marginTop: 24, alignItems: "start" }}>
        <div className="card stack">
          <details className="more">
            <summary>How we priced it {sample && <span className="sample-tag">Sample data</span>}</summary>
            <div className="stack" style={{ marginTop: 12 }}>
              <p className="small muted">Our price {usd(car.price)}. Similar listings, adjusted for mileage{sample ? ", are generated sample data in this demo (not real ads)" : ""}: typical asking price {usd(car.marketMedian)}. Asking prices, not completed sales.</p>
              {car.comps.length > 0 && (
                <div className="scroll-x" style={{ border: 0 }}>
                  <table className="table"><thead><tr><th>Listing</th><th className="r">Miles</th><th className="r">Asking</th><th className="r">Adjusted</th></tr></thead>
                    <tbody>{car.comps.slice(0, 6).map((x, i) => <tr key={i}><td>{x.year} {x.make} {x.model} {x.trim ?? ""}</td><td className="r">{x.miles.toLocaleString()}</td><td className="r">{usd(x.listPrice)}</td><td className="r">{usd(x.adjustedPrice ?? x.listPrice)}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
              <dl className="specs">{publishedAssumptions().slice(0, 2).map((a) => <div key={a.label}><dt>{a.label}</dt><dd className="small">{a.value}</dd></div>)}</dl>
            </div>
          </details>
        </div>
        <div className="card stack">
          <details className="more">
            <summary>Payment estimate</summary>
            <div style={{ marginTop: 12 }}><PaymentCalc price={car.price} /></div>
          </details>
        </div>
      </section>
    </div>
  );
}
