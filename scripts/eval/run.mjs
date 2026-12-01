// Runs the labeled evaluation cases through the real pipeline (upload → Gemini photo review →
// pricing) on a running server, scores them, and writes docs/pilot/eval-results.{json,md}.
// Usage: python3 scripts/eval/make_cases.py && node scripts/eval/run.mjs [baseUrl]
import fs from "node:fs";
import path from "node:path";

const BASE = process.argv[2] || "http://localhost:3310";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const { cases, labels } = JSON.parse(fs.readFileSync(path.join(ROOT, ".data-eval/cases.json"), "utf8"));
const TRUTH_CAR = { cx30: { make: "mazda", model: "cx30" }, rav4: { make: "toyota", model: "rav4" }, mixed: { make: "mazda", model: "cx30" } };
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function jpegSize(b) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return { w: 1280, h: 960 };
}
async function post(p, body) {
  const r = await fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p} ${r.status}: ${j.error}`);
  return j;
}

const rows = [];
for (const c of cases) {
  const t0 = Date.now();
  try {
    const sub = await post("/api/sell/submissions", { zip: c.stated.zip, year: c.stated.year, make: c.stated.make, model: c.stated.model, mileage: c.stated.mileage, vin: null, photoPath: c.path });
    for (const p of c.photos) {
      const b = fs.readFileSync(p.file);
      const { w, h } = jpegSize(b);
      await post("/api/sell/photos", { submissionId: sub.id, angle: p.angle, dataUrl: `data:image/jpeg;base64,${b.toString("base64")}`, width: w, height: h });
    }
    let analyzeOk = true;
    try { await post("/api/sell/analyze", { submissionId: sub.id }); } catch { analyzeOk = false; }
    const v = await post("/api/sell/finalize", { submissionId: sub.id });
    const ms = Date.now() - t0;
    const found = v.findings;
    const confirmed = found.filter((f) => f.status === "confirmed");
    const truthHit = (f) => c.truth.some((t) => t.panel === f.panel && t.types.includes(f.damageType));
    const falseFindings = confirmed.filter((f) => !truthHit(f));
    const missed = c.truth.filter((t) => !found.some((f) => f.panel === t.panel && t.types.includes(f.damageType)));
    const missedPriced = c.truth.filter((t) => !confirmed.some((f) => f.panel === t.panel && t.types.includes(f.damageType)));
    const photoIds = new Set(v.photos.map((p) => p.id));
    const recon = v.breakdown?.recon ?? [];
    const traceable = confirmed.every((f) => photoIds.has(f.photoId) && f.reconLow != null) && recon.length === confirmed.length;
    const truthCar = TRUTH_CAR[c.car];
    const visionOk = v.visionId ? norm(v.visionId.make) === truthCar.make && norm(v.visionId.model).includes(truthCar.model) : null;
    const flaggedMismatch = (v.idCheck?.mismatches ?? []).some((m) => m.startsWith("The photos look like")) || (v.reviewReasons ?? []).some((r) => /different car|doesn't match/.test(r));
    const differentVehiclePhoto = v.photos.some((p) => p.quality?.issues?.includes("different_vehicle"));
    rows.push({
      id: c.id, note: c.note, path: c.path, photos: c.photos.length, truth: c.truth.map((t) => t.panel).join("+") || "clean", analyzed: analyzeOk && v.photos.every((p) => p.analyzed),
      ms, offer: v.offer?.amount ?? null, status: v.status, confirmed: confirmed.map((f) => `${f.damageType}/${f.panel}`), inspect: found.filter((f) => f.status !== "confirmed").map((f) => `${f.damageType}/${f.panel}`),
      falseFindings: falseFindings.length, missed: missed.length, missedPriced: missedPriced.length, unseen: v.coverage?.unseen ?? [], unusable: v.photos.filter((p) => p.quality?.usable === false).length,
      traceable, vision: v.visionId ? `${v.visionId.make} ${v.visionId.model}` : null, visionOk, flaggedMismatch, differentVehiclePhoto,
    });
    console.log(`${c.id.padEnd(22)} ${String(ms).padStart(6)} ms  priced=[${rows.at(-1).confirmed.join(", ")}] inspect=[${rows.at(-1).inspect.join(", ")}] false=${falseFindings.length} missed=${missed.length} unseen=${rows.at(-1).unseen.join("/") || "-"} id=${rows.at(-1).vision} mismatchFlag=${flaggedMismatch}`);
  } catch (e) {
    rows.push({ id: c.id, note: c.note, error: String(e.message ?? e) });
    console.log(`${c.id.padEnd(22)} ERROR ${e.message}`);
  }
  await sleep(4500); // free-tier rate limit: 15 requests/minute per model
}

const ok = rows.filter((r) => !r.error);
const sum = (k) => ok.reduce((a, r) => a + (typeof r[k] === "number" ? r[k] : 0), 0);
const damaged = ok.filter((r) => r.truth !== "clean");
const clean = ok.filter((r) => r.truth === "clean" && !r.id.startsWith("mixed"));
const mismatchCases = ok.filter((r) => r.id.endsWith("mismatch"));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const summary = {
  ranAt: new Date().toISOString(), base: BASE, labels, cases: rows.length, completed: ok.length, errors: rows.length - ok.length,
  falseFindings: { total: sum("falseFindings"), casesWithAny: ok.filter((r) => r.falseFindings > 0).length, onCleanCar: clean.reduce((a, r) => a + r.falseFindings, 0) },
  missedVisibleDamage: { truthItems: damaged.length * 2, missedEntirely: damaged.reduce((a, r) => a + r.missed, 0), notPriced: damaged.reduce((a, r) => a + r.missedPriced, 0) },
  uncertainCases: ok.filter((r) => r.inspect.length > 0 || r.unusable > 0 || r.status === "needs_review").length,
  coverageGapsReported: ok.filter((r) => r.unseen.length > 0).length,
  traceablePricing: `${ok.filter((r) => r.traceable).length}/${ok.length}`,
  identity: { correct: ok.filter((r) => r.visionOk).length, mismatchCasesFlagged: `${mismatchCases.filter((r) => r.flaggedMismatch).length}/${mismatchCases.length}` },
  endToEndMs: { median: median(ok.map((r) => r.ms)), max: Math.max(...ok.map((r) => r.ms)) },
  shortVsFull: {
    full: ok.filter((r) => r.id === "cx30-full").map((r) => ({ false: r.falseFindings, unseen: r.unseen, ms: r.ms }))[0] ?? null,
    short: ok.filter((r) => r.id === "cx30-short").map((r) => ({ false: r.falseFindings, unseen: r.unseen, ms: r.ms }))[0] ?? null,
  },
};
fs.mkdirSync(path.join(ROOT, "docs/pilot"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "docs/pilot/eval-results.json"), JSON.stringify({ summary, rows }, null, 1));
const md = [
  `# Evaluation results (${summary.ranAt.slice(0, 10)})`, "",
  `Ran ${summary.cases} labeled cases against ${BASE} with the real Gemini photo review. Labels: ${labels}.`, "",
  "| Case | Photos | Truth | Priced findings | Needs inspection | False | Missed | Not photographed | Vehicle ID | Mismatch flagged | Time |",
  "|---|---|---|---|---|---|---|---|---|---|---|",
  ...rows.map((r) => r.error ? `| ${r.id} | | | ERROR: ${r.error} | | | | | | | |` : `| ${r.id} (${r.note}) | ${r.photos} | ${r.truth} | ${r.confirmed.join(", ") || "—"} | ${r.inspect.join(", ") || "—"} | ${r.falseFindings} | ${r.missed} | ${r.unseen.join(", ") || "—"} | ${r.vision ?? "—"} | ${r.flaggedMismatch ? "yes" : "no"} | ${(r.ms / 1000).toFixed(1)} s |`),
  "", "## Summary", "", "```json", JSON.stringify(summary, null, 1), "```", "",
];
fs.writeFileSync(path.join(ROOT, "docs/pilot/eval-results.md"), md.join("\n"));
console.log("\n" + JSON.stringify(summary, null, 1));
