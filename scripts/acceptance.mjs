// End-to-end check of the seller → team approval → buyer loop, plus the AI model-preview pipeline.
// Usage: ADMIN_PASS=... node scripts/acceptance.mjs [baseUrl] [set: rav4|cx30] [counterUsd]
const BASE = process.argv[2] || "http://localhost:3310";
const SET = process.argv[3] || "rav4";
const COUNTER = Number(process.argv[4] || 0);
let cookie = "";
const call = async (method, p, body, auth = false) => {
  const r = await fetch(BASE + p, { method, headers: { "Content-Type": "application/json", ...(auth && cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  const sc = r.headers.get("set-cookie");
  if (sc && auth) cookie = sc.split(";")[0];
  const text = await r.text();
  let j = null;
  try { j = JSON.parse(text); } catch { /* html */ }
  return { s: r.status, j, text };
};
const out = [];
const check = (name, ok, extra = "") => { out.push({ name, ok, extra }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`); };
const t0 = Date.now();

const demo = await call("POST", "/api/sell/demo", { set: SET });
check("sample car loaded (server-side)", demo.s === 200, `${demo.j?.photos?.length} photos`);
const an = await call("POST", "/api/sell/analyze", { submissionId: demo.j.id });
check("real model path ran", an.s === 200 && an.j.results.every((r) => r.analyzed), `${an.j?.ms} ms`);
const fin = await call("POST", "/api/sell/finalize", { submissionId: demo.j.id });
const v = fin.j;
check("estimate produced", fin.s === 200 && !!v.offer, `offer ${v.offer?.amount}, ${(Date.now() - t0) / 1000}s`);
const priced = v.findings.filter((f) => f.status === "confirmed");
check("each priced finding links to a submitted photo", priced.every((f) => v.photos.some((p) => p.id === f.photoId)), `${priced.length} priced, ${v.findings.length - priced.length} to inspect`);
check("each priced finding has a repair line in the breakdown", priced.length === v.breakdown.recon.length);
check("coverage reported", !!v.coverage, `unseen: ${v.coverage?.unseen.join(",") || "none"}`);
check("sample-data labels present", v.comps.every((c) => c.isSample) ? v.compsMeta?.isSample === true : true);
if (COUNTER) {
  const n = await call("POST", `/api/offers/${v.offer.id}/negotiate`, { message: `I was hoping for $${COUNTER.toLocaleString("en-US")}` });
  const a = n.j?.view?.offer?.amount;
  check("counter answered within limits", n.s === 200 && a >= v.offer.amount && a - v.offer.amount <= 400, `${v.offer.amount} → ${a}: ${n.j?.turn?.message?.slice(0, 140)}`);
}
const acc = await call("POST", `/api/offers/${v.offer.id}/action`, { action: "accept" });
check("seller accepts", acc.s === 200 && acc.j.offer.status === "accepted");
const carId = acc.j.inventoryId;
check("listing waits for team review", acc.j.listingStatus === "review");
const inv = await call("GET", "/api/inventory");
check("not public before approval", (await fetch(`${BASE}/cars/${carId}`)).status === 404 && !JSON.stringify(inv.j).includes(carId));

if (!process.env.ADMIN_PASS) { console.log("ADMIN_PASS not set: stopping before approval"); process.exit(0); }
const login = await call("POST", "/api/admin/login", { passcode: process.env.ADMIN_PASS }, true);
check("team login", login.s === 200);
const ap = await call("POST", "/api/admin/approve", { carId }, true);
check("team approves listing", ap.s === 200, `art queued: ${ap.j?.art?.status}`);
let art = null;
for (let i = 0; i < 30; i++) {
  art = (await call("GET", `/api/admin/car?id=${carId}`, null, true)).j?.art;
  if (art && !["queued", "generating"].includes(art.status)) break;
  await new Promise((r) => setTimeout(r, 3000));
}
check("art pipeline finished (ready, or blocked/failed with a reason)", !!art && ["ready", "blocked", "failed"].includes(art.status), `${art?.status}: ${art?.error ?? art?.url}`);
if (art?.status === "ready") {
  const pre = await (await fetch(`${BASE}/cars/${carId}`)).text();
  check("art hidden from buyers before team review", !pre.includes("AI-generated illustration"));
  if (process.env.ART_REVIEW === "manual") {
    // A person looks at the image first; approve or reject with /api/admin/art.
    console.log(`MANUAL REVIEW: open ${BASE}${art.url} then approve via the dashboard (car ${carId})`);
    process.exit(0);
  }
  const ok = await call("POST", "/api/admin/art", { carId, action: "approve" }, true);
  check("team approves art", ok.s === 200);
}
// Signed-out buyer (no cookie)
const page = await fetch(`${BASE}/cars/${carId}`);
const html = await page.text();
check("signed-out buyer can open the listing", page.status === 200);
if (art?.status === "ready") {
  const artRes = await fetch(BASE + art.url);
  check("saved artwork loads for a signed-out buyer", artRes.status === 200 && /image\//.test(artRes.headers.get("content-type") ?? ""), `${art.model}, ${artRes.headers.get("content-type")}`);
}
const photoUrls = [...new Set([...html.matchAll(/\/api\/photos\/p_[a-z0-9]+\.jpg/g)].map((m) => m[0]))];
const photoOk = (await Promise.all(photoUrls.map((u) => fetch(BASE + u).then((r) => r.status)))).every((s) => s === 200);
check("actual photos load for the buyer", photoUrls.length > 0 && photoOk, `${photoUrls.length} photo urls`);
check("each priced finding appears on the listing", priced.every((f) => html.includes(`finding-${f.id}`)));
check("seller ZIP/email not on the listing", !html.includes(`ZIP ${v.car.zip}`) && !/@example|contactEmail/.test(html));
if (art?.status === "ready") check("AI illustration labeled on the listing", html.includes("AI-generated illustration"));
console.log(`\n${out.filter((x) => x.ok).length}/${out.length} passed · listing ${BASE}/cars/${carId} · report ${BASE}/sell/${demo.j.id}`);
