// Creates the two classroom demo listings on a deployed site through the public seller flow
// (sample cars only, real AI photo review), accepts them, and prints what the team must approve.
// Usage: node scripts/prepare-demo-listings.mjs https://landside-motors.vercel.app
const BASE = process.argv[2] || "https://landside-motors.vercel.app";
const post = async (p, body) => {
  const r = await fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p} ${r.status}: ${j.error ?? "error"}`);
  return j;
};
for (const set of ["rav4", "cx30"]) {
  const t0 = Date.now();
  const sub = await post("/api/sell/demo", { set });
  await post("/api/sell/analyze", { submissionId: sub.id });
  const v = await post("/api/sell/finalize", { submissionId: sub.id });
  if (!v.offer) throw new Error(`${set}: no offer (${(v.reviewReasons ?? []).join("; ")})`);
  const acc = await post(`/api/offers/${v.offer.id}/action`, { action: "accept" });
  console.log(`${set}: ${v.findings.length} finding(s), offer $${v.offer.amount}, ${((Date.now() - t0) / 1000).toFixed(1)} s → listing ${acc.inventoryId} waiting for team approval`);
  console.log(`   seller report: ${BASE}/sell/${sub.id}`);
}
console.log(`\nNext: open ${BASE}/admin, click "Approve & list" on both cars, wait about 30 seconds, refresh, look at each AI illustration and click "Approve art" if it matches the car.`);
