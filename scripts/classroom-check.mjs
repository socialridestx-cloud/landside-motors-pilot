// Clicks through the classroom demo in a brand-new headless Chrome profile (signed out, no cookies):
// home → Sell my car → Damaged 2017 RAV4 → Analyze photos (live AI) → windshield deduction → photo,
// then Browse cars → RAV4 listing → Condition → windshield photo → AI-generated illustration.
// Usage: node scripts/classroom-check.mjs [baseUrl] [screenshotDir]
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const BASE = process.argv[2] || "https://landside-motors.vercel.app";
const OUT = process.argv[3] || tmpdir();
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const profile = mkdtempSync(path.join(tmpdir(), "lm-class-"));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--window-size=1366,900", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch { /* starting */ } }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.value;
const shot = async (name) => { const p = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(path.join(OUT, name), Buffer.from(p.data, "base64")); };
const waitFor = async (expr, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr)) return Date.now() - t; await sleep(200); } return null; };
const click = (sel, text) => ev(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(e => ${text ? `(new RegExp(${JSON.stringify(text)}, "i").test(e.textContent.trim()) || new RegExp(${JSON.stringify(text)}, "i").test(e.getAttribute("aria-label") || ""))` : "true"}); if (!el) return false; el.click(); return true; })()`);
const out = { base: BASE, checks: [] };
const check = (name, ok, detail = "") => { out.checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`); };

await send("Page.enable");
await send("Page.navigate", { url: BASE + "/" });
await waitFor(`document.readyState === "complete"`);
await sleep(800);
const home = await ev(`({ cookies: document.cookie, sell: !![...document.querySelectorAll('a')].find(a => a.textContent.trim() === 'Sell my car'), browse: !![...document.querySelectorAll('a')].find(a => a.textContent.trim() === 'Browse cars'), img: document.querySelector('.home-photo img')?.getAttribute('src'), mazdaSample: /cx30|CX-30 \\(8-angle|Clean 2026/i.test(document.body.innerHTML) })`);
check("home opens signed out with Sell my car and Browse cars", home.sell && home.browse && home.cookies === "", `photo ${home.img}`);
check("no Mazda sample on the homepage", !home.mazdaSample && !/cx30/.test(home.img ?? ""));
await shot("01-home.png");

await click("a", "^Sell my car$");
await waitFor(`location.pathname === "/sell" && !![...document.querySelectorAll('button')].find(b => /Damaged 2017 RAV4/.test(b.textContent))`);
const sampleButtons = await ev(`[...document.querySelectorAll('button')].filter(b => /sample|RAV4|CX-30|Mazda/i.test(b.textContent)).map(b => b.textContent.trim())`);
check("only the RAV4 sample car is offered", sampleButtons.length === 1 && /RAV4/.test(sampleButtons[0]), JSON.stringify(sampleButtons));
await click("button", "Damaged 2017 RAV4");
await waitFor(`!![...document.querySelectorAll('button')].find(b => /Analyze photos/.test(b.textContent))`);
const t0 = Date.now();
await click("button", "Analyze photos");
const msToResult = await waitFor(`/^\\/sell\\/s_/.test(location.pathname) && !!document.querySelector('.offer-amount')`, 90000);
const total = Date.now() - t0;
check("live AI analysis reaches the estimate", msToResult != null, `${(total / 1000).toFixed(1)} s from Analyze to estimate`);
await sleep(600);
const result = await ev(`({ url: location.href, offer: document.querySelector('.offer-amount')?.textContent, rows: [...document.querySelectorAll('.adj')].map(r => r.textContent.replace(/\\s+/g, ' ').trim()), unseen: /Rear: not photographed/.test(document.body.textContent), sample: /SAMPLE DATA/i.test(document.body.textContent) })`);
const wind = result.rows.find((r) => /windshield/i.test(r)), hood = result.rows.find((r) => /hood/i.test(r));
check("windshield finding with repair estimate and deduction", !!wind && /Repair estimate \$[\d,]+–\$[\d,]+/.test(wind) && /−\$[\d,]+/.test(wind), wind);
check("hood finding with repair estimate and deduction", !!hood && /Repair estimate/.test(hood) && /−\$[\d,]+/.test(hood), hood);
check("rear flagged as not photographed; sample data labeled", result.unseen && result.sample, `offer ${result.offer}`);
await shot("02-result.png");
await click("button.thumb", "windshield");
await waitFor(`!!document.querySelector('[role=dialog] img')`, 8000);
await sleep(800);
const lb = await ev(`(() => { const d = document.querySelector('[role=dialog]'); const img = d?.querySelector('img'); return { caption: d?.textContent.slice(0, 160), src: img?.getAttribute('src'), loaded: !!(img?.complete && img.naturalWidth), box: !!d?.querySelector('.pin-box') }; })()`);
check("windshield deduction opens its source photo with the box", lb.loaded && lb.box && /windshield/i.test(lb.caption ?? ""), `${lb.src}`);
await shot("03-windshield-photo.png");
await ev(`document.querySelector('[aria-label="Close photo viewer"]')?.click()`);

await send("Page.navigate", { url: BASE + "/inventory" });
await waitFor(`!!document.querySelector('a.car-tile')`);
await sleep(500);
const cards = await ev(`[...document.querySelectorAll('a.car-tile')].map(a => ({ href: a.getAttribute('href'), title: a.querySelector('h3')?.textContent }))`);
check("inventory has no Mazda sample listing", !cards.some((c) => /2026 Mazda CX-30/.test(c.title ?? "")), cards.map((c) => c.title).join(" | "));
await click("a.car-tile", "2017 Toyota RAV4");
await waitFor(`/^\\/cars\\//.test(location.pathname) && !!document.querySelector('.gal-tabs')`);
await sleep(800);
const listing = await ev(`({ url: location.pathname, photos: [...document.querySelectorAll('img')].filter(i => /\\/api\\/photos\\/p_/.test(i.src) && i.complete && i.naturalWidth).length, findings: [...document.querySelectorAll('.finding b')].map(b => b.textContent), zip: /ZIP \\d{5}/.test(document.body.textContent) })`);
check("RAV4 listing shows actual photos and the same findings, no seller ZIP", listing.photos > 0 && listing.findings.some((f) => /windshield/i.test(f)) && listing.findings.some((f) => /hood/i.test(f)) && !listing.zip, `${listing.url} · ${listing.photos} photos loaded · ${listing.findings.join(", ")}`);
await click("[role=tab]", "Condition");
await sleep(300);
await click(".gal-grid button", "windshield");
await waitFor(`!!document.querySelector('[role=dialog] img')`, 8000);
await sleep(800);
const cond = await ev(`(() => { const d = document.querySelector('[role=dialog]'); const img = d?.querySelector('img'); return { caption: d?.textContent.slice(0, 120), loaded: !!(img?.complete && img.naturalWidth) }; })()`);
check("buyer Condition tab opens the windshield photo", cond.loaded && /windshield/i.test(cond.caption ?? ""), cond.caption);
await ev(`document.querySelector('[aria-label="Close photo viewer"]')?.click()`);
await sleep(300);
await click("button", "AI-generated illustration");
await waitFor(`!!document.querySelector('[role=dialog] img')`, 8000);
await sleep(1200);
const art = await ev(`(() => { const d = document.querySelector('[role=dialog]'); const img = d?.querySelector('img'); return { caption: d?.textContent.slice(0, 140), src: img?.getAttribute('src'), loaded: !!(img?.complete && img.naturalWidth) }; })()`);
check("separately labeled AI illustration opens full size", art.loaded && /AI-generated illustration/.test(art.caption ?? "") && /Not a photo of this car/.test(art.caption ?? ""), art.src);
await shot("04-illustration.png");
writeFileSync(path.join(OUT, "classroom-check.json"), JSON.stringify(out, null, 1));
console.log(`\n${out.checks.filter((c) => c.ok).length}/${out.checks.length} passed`);
ws.close();
chrome.kill();
