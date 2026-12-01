// Runs the full seller flow against a running site, like the browser does, and prints timings.
// Usage: node scripts/run-demo.mjs [baseUrl] [demoSet]

const BASE = process.argv[2] || "http://localhost:3300";
const SET = process.argv[3] || "cx30";
const post = async (p, body) => {
  const r = await fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${p}: ${j.error}`);
  return j;
};
const t0 = Date.now();
// The demo car is created server-side (only this route can mark a submission as demo).
const sub = await post("/api/sell/demo", { set: SET });
const ids = sub.photos.map((p) => p.photoId);
const tUp = Date.now();
try {
  const r = await post("/api/sell/analyze", { submissionId: sub.id });
  console.log(`one-call analysis: ${r.ms} ms, findings ${r.results.reduce((a, x) => a + x.findings.length, 0)}, analyzed ${r.results.filter((x) => x.analyzed).length}/${r.results.length}`);
} catch (e) {
  console.log("one-call analysis failed:", e.message, "→ falling back to batches");
  for (let k = 0; k < ids.length; k += 3) {
    const t = Date.now();
    const r = await post("/api/sell/analyze-photo", { submissionId: sub.id, photoIds: ids.slice(k, k + 3) });
    console.log(`batch ${k / 3 + 1}: ${Date.now() - t} ms, findings ${r.results.reduce((a, x) => a + x.findings.length, 0)}`);
  }
}
const tAn = Date.now();
const view = await post("/api/sell/finalize", { submissionId: sub.id });
const tFin = Date.now();
console.log(`upload ${tUp - t0} ms | photos ${tAn - tUp} ms | finalize ${tFin - tAn} ms | total ${((tFin - t0) / 1000).toFixed(1)} s`);
console.log("car:", view.visionId ? `${view.visionId.make} ${view.visionId.model} ${view.visionId.year_min}-${view.visionId.year_max} (conf ${view.visionId.confidence})` : "no vision id");
console.log("offer:", view.offer?.amount, "| grade:", view.grade, "| findings:", view.findings.length, "| explanation:", view.explanation?.headline);
console.log("report:", `${BASE}/sell/${view.id}`);
