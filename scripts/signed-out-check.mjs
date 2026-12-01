// Opens a listing in a brand-new headless Chrome profile (signed out), clicks the AI illustration
// button, and reports what the full-size viewer says. Saves a screenshot next to the given path.
// Usage: node scripts/signed-out-check.mjs <listingUrl> <screenshot.png>
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const [url, shot] = process.argv.slice(2);
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const profile = mkdtempSync(path.join(tmpdir(), "lm-clean-"));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--window-size=1280,900", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch { /* starting */ } }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result.value;

await send("Page.enable");
await send("Page.navigate", { url });
await sleep(4000);
const before = await evaluate(`({ cookies: document.cookie, title: document.title, button: !![...document.querySelectorAll('button')].find(b => /AI-generated illustration/.test(b.textContent)), photos: document.querySelectorAll('img[src*="/api/photos/p_"]').length })`);
await evaluate(`[...document.querySelectorAll('button')].find(b => /AI-generated illustration/.test(b.textContent))?.click()`);
await sleep(1500);
const dialog = await evaluate(`(() => { const d = document.querySelector('[role=dialog]'); const img = d?.querySelector('img'); return d ? { text: d.textContent.slice(0, 200), img: img?.getAttribute('src'), loaded: img?.complete && img?.naturalWidth > 0, width: img?.naturalWidth } : null; })()`);
const png = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(shot, Buffer.from(png.data, "base64"));
console.log(JSON.stringify({ url, before, dialog }, null, 1));
ws.close();
chrome.kill();
