"use client";
import { useMemo, useState } from "react";
import type { InventoryCar } from "@/lib/types";
import { CarTile } from "./CarTile";

type Car = Omit<InventoryCar, "cost">;
const bodyOf = (b: string) => (/pickup|truck/i.test(b) ? "Pickup" : /suv|sport utility|crossover|mpv/i.test(b) ? "SUV" : /sedan/i.test(b) ? "Sedan" : /hatch/i.test(b) ? "Hatchback" : b || "Other");

export function InventoryBrowser({ cars }: { cars: Car[] }) {
  const [q, setQ] = useState("");
  const [make, setMake] = useState("");
  const [body, setBody] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxMiles, setMaxMiles] = useState("");
  const [minYear, setMinYear] = useState("");
  const [sort, setSort] = useState("new");
  const makes = useMemo(() => [...new Set(cars.map((c) => c.make))].sort(), [cars]);
  const bodies = useMemo(() => [...new Set(cars.map((c) => bodyOf(c.body)))].sort(), [cars]);

  const shown = useMemo(() => {
    const t = q.toLowerCase().trim();
    let r = cars.filter((c) =>
      (!t || `${c.year} ${c.make} ${c.model} ${c.trim ?? ""} ${c.color}`.toLowerCase().includes(t)) &&
      (!make || c.make === make) && (!body || bodyOf(c.body) === body) &&
      (!maxPrice || c.price <= Number(maxPrice)) && (!maxMiles || c.miles <= Number(maxMiles)) && (!minYear || c.year >= Number(minYear)));
    r = [...r].sort((a, b) => (sort === "price" ? a.price - b.price : sort === "price_desc" ? b.price - a.price : sort === "miles" ? a.miles - b.miles : sort === "year" ? b.year - a.year : b.createdAt.localeCompare(a.createdAt)));
    return r;
  }, [cars, q, make, body, maxPrice, maxMiles, minYear, sort]);

  const [more, setMore] = useState(false);
  const active = [body, maxMiles, minYear].filter(Boolean).length + (sort !== "new" ? 1 : 0);
  return (
    <div className="stack">
      <div className="filters-bar card card-tight" aria-label="Search and filters">
        <label className="field" style={{ flex: "2 1 220px" }}>Search<input id="inv-q" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Pathfinder" /></label>
        <label className="field" style={{ flex: "1 1 140px" }}>Make<select id="inv-make" className="input" value={make} onChange={(e) => setMake(e.target.value)}><option value="">Any</option>{makes.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label className="field" style={{ flex: "1 1 140px" }}>Max price<select id="inv-price" className="input" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)}><option value="">Any</option>{[20000, 25000, 30000, 35000, 40000].map((p) => <option key={p} value={p}>${p.toLocaleString()}</option>)}</select></label>
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: "end" }} aria-expanded={more} aria-controls="more-filters" onClick={() => setMore((m) => !m)}>More filters{active ? ` (${active})` : ""}</button>
      </div>
      {more && (
        <div id="more-filters" className="filters-bar card card-tight">
          <label className="field">Body<select id="inv-body" className="input" value={body} onChange={(e) => setBody(e.target.value)}><option value="">Any</option>{bodies.map((m) => <option key={m}>{m}</option>)}</select></label>
          <label className="field">Max miles<select id="inv-miles" className="input" value={maxMiles} onChange={(e) => setMaxMiles(e.target.value)}><option value="">Any</option>{[15000, 30000, 50000, 75000].map((p) => <option key={p} value={p}>{p.toLocaleString()}</option>)}</select></label>
          <label className="field">Year from<select id="inv-year" className="input" value={minYear} onChange={(e) => setMinYear(e.target.value)}><option value="">Any</option>{[2018, 2020, 2022, 2024].map((p) => <option key={p}>{p}</option>)}</select></label>
          <label className="field">Sort<select id="inv-sort" className="input" value={sort} onChange={(e) => setSort(e.target.value)}><option value="new">Newest listed</option><option value="price">Price: low to high</option><option value="price_desc">Price: high to low</option><option value="miles">Lowest miles</option><option value="year">Newest model year</option></select></label>
        </div>
      )}
      <p className="small muted">{shown.length} car{shown.length === 1 ? "" : "s"}</p>
      {shown.length ? <div className="car-grid">{shown.map((c) => <CarTile key={c.id} car={c} />)}</div> : <div className="notice">No cars match those filters. Try widening the price or mileage.</div>}
    </div>
  );
}
