"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ANGLES, REQUIRED_ANGLES, SHORT_PATH, type AngleId } from "@/lib/types";
import { catalogYears, makesFor, modelsFor, supportStatus } from "@/lib/catalog";
import { Combo } from "./Combo";

type Shot = { key: string; angle: AngleId | ""; dataUrl: string; w: number; h: number; source: "file" | "camera" };
type Step = { key: string; label: string; state: "wait" | "run" | "ok" | "warn" | "err"; note?: string };
type Config = { uploads: "open" | "code" | "off"; aiMode: "live" | "offline"; provider: string | null; visionModel: string | null };
type Fixture = { id: "rav4" | "cx30"; label: string; note: string; details: Record<string, string>; credit?: { by: string; license: string; url: string }; photos: { angle: AngleId; file: string }[] };

const FIXTURE_IDS = ["rav4", "cx30"] as const;
/** Sample cars with a saved, clearly labeled result to fall back on when the AI provider is down. */
const SAVED_RESULTS: string[] = ["rav4"];
const FORM_KEY = "lm-sell-form";
const label = (a: AngleId | "") => ANGLES.find((x) => x.id === a)?.label ?? "Pick a view";
const SHORT_VIEWS: AngleId[] = ["front_left", "front_right", "rear_left", "rear_right", "front", "rear", "left", "right", "damage_1", "damage_2", "interior_front", "dashboard"];
const MAX_PHOTOS = 16;

/** Downscale in the browser to 1280px on the long edge. Runs on the device; nothing is uploaded here. */
async function downscale(file: Blob): Promise<{ dataUrl: string; w: number; h: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
  return drawScaled(bmp, bmp.width, bmp.height);
}
function drawScaled(src: CanvasImageSource, sw: number, sh: number) {
  const scale = Math.min(1, 1280 / Math.max(sw, sh));
  const w = Math.round(sw * scale), h = Math.round(sh * scale);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d")!.drawImage(src, 0, 0, w, h);
  // Re-encoding through a canvas drops EXIF, including GPS location.
  return { dataUrl: c.toDataURL("image/jpeg", 0.82), w, h };
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>) {
  const out: R[] = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

/** Which views still help: the short path needs one front corner and the opposite rear corner. */
export function shortPathGaps(angles: (AngleId | "")[]) {
  const front = angles.find((a) => (SHORT_PATH.front as string[]).includes(a));
  const wantRear = front === "front_right" ? "rear_left" : "rear_right";
  const hasRear = angles.some((a) => (SHORT_PATH.rear as string[]).includes(a) || a === "rear");
  return { front: !!front, rear: hasRear, wantRear: wantRear as AngleId };
}
/** Suggest a view for each new photo, in the order a seller usually shoots them. */
export function autoAssign(existing: (AngleId | "")[], count: number, mode: "short" | "full"): (AngleId | "")[] {
  const order: AngleId[] = mode === "full" ? [...REQUIRED_ANGLES, "wheel", "interior_front", "interior_rear", "dashboard", "trunk", "damage_1", "damage_2"] : ["front_left", "rear_right", "damage_1", "damage_2"];
  const taken = new Set(existing.filter(Boolean));
  const out: (AngleId | "")[] = [];
  for (let i = 0; i < count; i++) {
    const next = order.find((a) => !taken.has(a)) ?? "";
    if (next) taken.add(next);
    out.push(next);
  }
  return out;
}

export function SellFlow() {
  const router = useRouter();
  const [stage, setStage] = useState<"car" | "photos" | "running">("car");
  const [cfg, setCfg] = useState<Config | null>(null);
  const [form, setForm] = useState({ vin: "", year: "", make: "", model: "", zip: "", mileage: "" });
  const [notListed, setNotListed] = useState(false);
  const [vinState, setVinState] = useState<{ s: "idle" | "loading" | "found" | "fail"; msg?: string; found?: { year: number | null; make: string; model: string; support: string } }>({ s: "idle" });
  const [fixture, setFixture] = useState<Fixture | null>(null);
  const [mode, setMode] = useState<"short" | "full">("short");
  const [shots, setShots] = useState<Shot[]>([]);
  const [pilotCode, setPilotCode] = useState("");
  const [camera, setCamera] = useState<"closed" | "explain" | "starting" | "live" | "error">("closed");
  const [camErr, setCamErr] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [providerDown, setProviderDown] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const busy = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const replaceKey = useRef<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  // Keep typed entries (never photos) if the seller goes back or retries. Per tab, cleared when the tab closes.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(FORM_KEY) ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from browser storage on mount
      if (saved && typeof saved === "object") setForm((f) => ({ ...f, ...saved }));
    } catch { /* storage unavailable: start empty */ }
  }, []);
  useEffect(() => { try { if (!fixture) sessionStorage.setItem(FORM_KEY, JSON.stringify(form)); } catch { /* ignore */ } }, [form, fixture]);

  // Only metadata: whether own-photo uploads are allowed and which AI provider receives them.
  useEffect(() => { fetch("/api/sell/config").then((r) => r.json()).then(setCfg).catch(() => setCfg({ uploads: "off", aiMode: "offline", provider: null, visionModel: null })); }, []);
  // Camera tracks always stop when the camera panel closes or the page goes away.
  const stopCamera = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  useEffect(() => stopCamera, []);
  useEffect(() => { if (stage !== "photos") stopCamera(); }, [stage]);

  const years = useMemo(() => catalogYears(), []);
  const yearNum = form.year && form.year !== "unknown" ? Number(form.year) : null;
  const makes = useMemo(() => makesFor(yearNum), [yearNum]);
  const models = useMemo(() => modelsFor(yearNum, form.make), [yearNum, form.make]);
  const support = notListed ? "unsupported" : form.make && form.model ? supportStatus(yearNum, form.make, form.model) : null;

  // Changing a parent clears children that no longer fit.
  function setYear(y: string) {
    const n = y && y !== "unknown" ? Number(y) : null;
    const keepMake = form.make && makesFor(n).includes(form.make);
    const keepModel = keepMake && modelsFor(n, form.make).includes(form.model);
    setForm({ ...form, year: y, make: keepMake ? form.make : "", model: keepModel ? form.model : "" });
  }
  const setMake = (m: string) => setForm({ ...form, make: m, model: m === form.make ? form.model : "" });

  async function lookupVin() {
    const vin = form.vin.toUpperCase().replace(/\s/g, "");
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return setVinState({ s: "fail", msg: "A VIN has 17 letters and numbers (no I, O or Q)." });
    setVinState({ s: "loading" });
    try {
      const j = await (await fetch(`/api/sell/vehicle?vin=${vin}`)).json();
      if (!j.ok) return setVinState({ s: "fail", msg: j.message ?? j.error });
      setVinState({ s: "found", found: { year: j.year, make: j.make, model: j.model, support: j.support } });
    } catch {
      setVinState({ s: "fail", msg: "The VIN lookup isn't responding. Pick the year, make and model below; we'll keep your VIN." });
    }
  }
  function confirmVin() {
    const f = vinState.found!;
    const mk = makesFor(null).find((m) => m.toLowerCase() === f.make.toLowerCase());
    const md = mk ? modelsFor(null, mk).find((m) => m.toLowerCase().replace(/[^a-z0-9]/g, "") === f.model.toLowerCase().replace(/[^a-z0-9]/g, "")) : undefined;
    if (mk && md) { setNotListed(false); setForm({ ...form, year: f.year ? String(f.year) : "unknown", make: mk, model: md }); }
    else { setNotListed(true); setForm({ ...form, year: f.year ? String(f.year) : "unknown", make: f.make, model: f.model }); }
    setVinState({ s: "idle", msg: "Filled in from your VIN. Check it below." });
  }

  function carValid() {
    if (!form.year) return "Pick the model year, or choose “Not sure”.";
    if (!form.make || !form.model) return notListed ? "Type the make and model." : "Pick the make and model, or tick “My car isn't listed”.";
    if (!/^\d{5}$/.test(form.zip)) return "Enter a 5-digit ZIP code.";
    if (form.mileage === "" || Number(form.mileage) < 0) return "Enter the mileage.";
    if (form.vin && form.vin.replace(/\s/g, "").length !== 17) return "A VIN has 17 characters. Leave it blank if you don't have it.";
    return null;
  }

  async function chooseFixture(id: Fixture["id"]) {
    setErr(null);
    try {
      const m = await (await fetch(`/demo/${id}/manifest.json`)).json();
      setFixture({ id, label: m.label, note: m.note, details: m.details, credit: m.credit, photos: m.photos });
      setForm({ vin: "", year: m.details.year, make: m.details.make, model: m.details.model, zip: m.details.zip, mileage: m.details.mileage });
      setNotListed(false);
      setShots([]);
      setStage("photos");
    } catch {
      setErr("Couldn't load the sample car. Please try again.");
    }
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return; // cancelled picker: nothing changes
    setErr(null);
    const list = [...files].slice(0, MAX_PHOTOS);
    const decoded: { dataUrl: string; w: number; h: number }[] = [];
    let failed = 0;
    for (const f of list) {
      try { decoded.push(await downscale(f)); } catch { failed++; }
    }
    if (failed) setErr(`${failed} photo${failed > 1 ? "s" : ""} couldn't be opened. On a computer, use JPEG or PNG; on a phone, any photo works.`);
    const target = replaceKey.current;
    replaceKey.current = null;
    setShots((cur) => {
      if (target && decoded[0]) return cur.map((s) => (s.key === target ? { ...s, ...decoded[0], source: "file" } : s));
      const room = Math.max(0, MAX_PHOTOS - cur.length);
      const angles = autoAssign(cur.map((s) => s.angle), Math.min(room, decoded.length), mode);
      return [...cur, ...decoded.slice(0, room).map((d, i) => ({ key: crypto.randomUUID(), angle: angles[i], source: "file" as const, ...d }))];
    });
  }
  function openPicker(replace?: string) {
    replaceKey.current = replace ?? null;
    if (picker.current) { picker.current.multiple = !replace; picker.current.value = ""; picker.current.click(); }
  }
  function setAngle(key: string, angle: AngleId | "") {
    // One photo per view: picking a view another photo has clears it there.
    setShots((cur) => cur.map((s) => (s.key === key ? { ...s, angle } : angle && s.angle === angle ? { ...s, angle: "" } : s)));
  }

  async function startCamera() {
    setCamErr(null);
    if (!navigator.mediaDevices?.getUserMedia) { setCamera("error"); setCamErr("This browser can't open the camera here. Choose photos instead."); return; }
    setCamera("starting");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 } }, audio: false });
      stream.current = s;
      setCamera("live");
      requestAnimationFrame(() => { if (video.current) { video.current.srcObject = s; void video.current.play().catch(() => {}); } });
    } catch (e) {
      stopCamera();
      const name = (e as DOMException)?.name;
      setCamera("error");
      setCamErr(name === "NotAllowedError" ? "Camera permission was declined. You can choose photos from your device instead." : name === "NotFoundError" ? "No camera was found. Choose photos from your device instead." : "The camera couldn't start. Choose photos from your device instead.");
    }
  }
  function capture() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const d = drawScaled(v, v.videoWidth, v.videoHeight);
    setShots((cur) => cur.length >= MAX_PHOTOS ? cur : [...cur, { key: crypto.randomUUID(), angle: autoAssign(cur.map((s) => s.angle), 1, mode)[0], source: "camera", ...d }]);
  }
  function closeCamera() { stopCamera(); setCamera("closed"); }

  const assigned = shots.filter((s) => s.angle);
  const gaps = shortPathGaps(shots.map((s) => s.angle));
  const fullMissing = REQUIRED_ANGLES.filter((a) => !shots.some((s) => s.angle === a));
  const unassigned = shots.filter((s) => !s.angle).length;
  const canAnalyze = fixture ? true : assigned.length > 0 && unassigned === 0 && (mode === "short" ? gaps.front : fullMissing.length === 0);
  const upd = (key: string, patch: Partial<Step>) => setSteps((s) => s.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  async function run() {
    if (busy.current || !canAnalyze) return;
    busy.current = true;
    stopCamera();
    setCamera("closed");
    setErr(null);
    setStage("running");
    const count = fixture ? fixture.photos.length : assigned.length;
    setSteps([
      { key: "upload", label: fixture ? `Loading the sample car's ${count} photos` : `Uploading ${count} photo${count > 1 ? "s" : ""}`, state: "run" },
      { key: "analyze", label: "AI photo review: what's visible on each panel", state: "wait" },
      { key: "final", label: "Decoding the VIN (NHTSA), checking recalls, comparing listings, computing the estimate", state: "wait" },
    ]);
    try {
      let sid: string;
      let uploaded: { angle: string; photoId: string }[];
      if (fixture) {
        const r = await fetch("/api/sell/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ set: fixture.id }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        sid = j.id; uploaded = j.photos;
      } else {
        const code = pilotCode.trim() || null;
        const sr = await fetch("/api/sell/submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          zip: form.zip, year: yearNum, make: form.make.trim() || null, model: form.model.trim() || null, mileage: Number(form.mileage), vin: form.vin.trim() || null, photoPath: mode, pilotCode: code,
        }) });
        const sj = await sr.json();
        if (!sr.ok) throw new Error(sj.error);
        sid = sj.id;
        uploaded = await pool(assigned, 4, async (s) => {
          const r = await fetch("/api/sell/photos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ submissionId: sid, angle: s.angle, dataUrl: s.dataUrl, width: s.w, height: s.h, pilotCode: code }) });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error);
          return { angle: s.angle, photoId: j.photoId as string };
        });
      }
      upd("upload", { state: "ok" });
      upd("analyze", { state: "run" });
      const all = await fetch("/api/sell/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ submissionId: sid }) });
      if (all.ok) {
        const j = await all.json();
        const n = (j.results as { findings: unknown[] }[]).reduce((a, x) => a + x.findings.length, 0);
        upd("analyze", { state: "ok", note: n ? `${n} item${n > 1 ? "s" : ""} found` : "No visible damage in the photos" });
      } else {
        // Fallback: smaller batches, one at a time.
        let ok = 0;
        for (let k = 0; k < uploaded.length; k += 3) {
          const r = await fetch("/api/sell/analyze-photo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ submissionId: sid, photoIds: uploaded.slice(k, k + 3).map((u) => u.photoId) }) });
          if (r.ok) ok++;
        }
        upd("analyze", ok ? { state: "ok", note: "Reviewed in smaller batches" } : { state: "warn", note: "The AI review didn't run; a person will review the photos" });
        // For a sample car, an estimate without the photo review would be misleading: stop and offer the saved result.
        if (!ok && fixture) throw Object.assign(new Error("The AI photo review (Google Gemini) isn't responding right now."), { providerDown: true });
      }
      upd("final", { state: "run" });
      const fr = await fetch("/api/sell/finalize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ submissionId: sid }) });
      const fj = await fr.json();
      if (!fr.ok) throw new Error(fj.error);
      upd("final", { state: "ok" });
      router.push(`/sell/${sid}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      setProviderDown(!!fixture);
      setSteps((s) => s.map((x) => (x.state === "run" ? { ...x, state: "err" } : x)));
      busy.current = false;
    }
  }

  const bar = (
    <div className="steps-bar" aria-label="Progress">
      <span className={stage === "car" ? "on" : "done"}>1 · Your car</span>
      <span className={stage === "photos" ? "on" : stage === "running" ? "done" : ""}>2 · Photos</span>
      <span className={stage === "running" ? "on" : ""}>3 · Estimate</span>
    </div>
  );

  const samples = (
    <div className="row" style={{ gap: 8 }}>
      <span className="small muted">No car handy? Try a sample:</span>
      {FIXTURE_IDS.map((id) => (
        <button key={id} className="btn btn-ghost btn-sm" onClick={() => chooseFixture(id)}>{id === "rav4" ? "Damaged 2017 RAV4" : "Clean 2026 CX-30"}</button>
      ))}
    </div>
  );

  if (stage === "car")
    return (
      <div className="stack" style={{ maxWidth: 760 }}>
        {bar}
        <div className="card stack">
          {samples}
          <div className="stack" style={{ gap: 8 }}>
            <label className="field" htmlFor="vin">VIN (optional)</label>
            <div className="row" style={{ gap: 8 }}>
              <input id="vin" className="input mono" style={{ flex: 1, minWidth: 200 }} maxLength={17} value={form.vin} onChange={(e) => { setForm({ ...form, vin: e.target.value.toUpperCase() }); setVinState({ s: "idle" }); }} placeholder="17 characters, on the windshield or door jamb" />
              <button className="btn btn-ghost" onClick={lookupVin} disabled={!form.vin || vinState.s === "loading"}>{vinState.s === "loading" ? "Looking up…" : "Look up"}</button>
            </div>
            {vinState.s === "found" && vinState.found && (
              <div className="notice row" style={{ alignItems: "center" }}>
                <span>NHTSA says: <b>{[vinState.found.year, vinState.found.make, vinState.found.model].filter(Boolean).join(" ")}</b>. Is this your car?{vinState.found.support === "unsupported" ? " We can't price this model automatically yet; a team member will." : ""}</span>
                <span className="spacer" />
                <button className="btn btn-primary btn-sm" onClick={confirmVin}>Yes, use this</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setVinState({ s: "idle" })}>No, I&apos;ll pick</button>
              </div>
            )}
            {vinState.s === "fail" && <div className="notice warn small">{vinState.msg}</div>}
            {vinState.s === "idle" && vinState.msg && <span className="small muted">{vinState.msg}</span>}
          </div>

          <div className="grid-form">
            <label className="field">Year
              <select id="year" className="input" value={form.year} onChange={(e) => setYear(e.target.value)}>
                <option value="">Pick a year</option>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
                <option value="unknown">Not sure</option>
              </select>
            </label>
            {notListed ? (
              <>
                <label className="field">Make<input id="make-text" className="input" value={form.make} onChange={(e) => setForm({ ...form, make: e.target.value })} placeholder="e.g. Chevrolet" /></label>
                <label className="field">Model<input id="model-text" className="input" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="e.g. Silverado 1500" /></label>
              </>
            ) : (
              <>
                <Combo id="make" label="Make" value={form.make} options={makes} onChange={setMake} placeholder={form.year ? "Type or pick" : "Pick a year first"} disabled={!form.year} emptyText="Not listed? Tick the box below." />
                <Combo id="model" label="Model" value={form.model} options={models} onChange={(m) => setForm({ ...form, model: m })} placeholder={form.make ? "Type or pick" : "Pick a make first"} disabled={!form.make} emptyText="Not listed? Tick the box below." />
              </>
            )}
            <label className="field">ZIP code<input id="zip" className="input" inputMode="numeric" maxLength={5} value={form.zip} onChange={(e) => setForm({ ...form, zip: e.target.value.replace(/\D/g, "") })} placeholder="75235" /></label>
            <label className="field">Mileage<input id="mileage" className="input" inputMode="numeric" value={form.mileage} onChange={(e) => setForm({ ...form, mileage: e.target.value.replace(/\D/g, "") })} placeholder="42000" /></label>
          </div>
          <label className="row small" style={{ gap: 8 }}>
            <input id="not-listed" type="checkbox" checked={notListed} onChange={(e) => { setNotListed(e.target.checked); setForm({ ...form, make: "", model: "" }); }} />
            My car isn&apos;t listed (you still get the photo report; a team member sets the price)
          </label>
          {support === "unsupported" && !notListed && <div className="notice warn small">We can&apos;t price that model year automatically. You&apos;ll still get the photo report, and a team member sets the price.</div>}
          {form.year === "unknown" && <div className="notice small">That&apos;s fine. The photo review estimates the year, and a team member confirms it before giving a price.</div>}
          {err && <div className="notice err">{err}</div>}
          <div className="row">
            <span className="small muted">We ask for your email after you see the estimate, only if you want a copy.</span>
            <span className="spacer" />
            <button className="btn btn-primary" onClick={() => { const e = carValid(); setErr(e); if (!e) { setFixture(null); setStage("photos"); } }}>Continue to photos →</button>
          </div>
        </div>
      </div>
    );

  if (stage === "photos") {
    const uploadsOff = !fixture && cfg?.uploads === "off";
    return (
      <div className="stack" style={{ maxWidth: 900 }}>
        {bar}
        {/* One hidden picker, opened only by an explicit button press. No capture attribute: phones offer the photo library and the camera. */}
        <input ref={picker} type="file" accept="image/*" multiple hidden aria-hidden tabIndex={-1} data-testid="photo-picker" onChange={(e) => void addFiles(e.target.files)} />

        {fixture ? (
          <div className="card stack">
            <div className="row"><b style={{ fontSize: 18 }}>Sample car: {fixture.label}</b><span className="spacer" /><button className="link-btn small" onClick={() => { setFixture(null); setStage("car"); }}>Use my own car instead</button></div>
            <p className="small muted">{fixture.note}</p>
            <div className="photo-tiles">
              {fixture.photos.map((p) => (
                <figure key={p.file} className="tile">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/demo/${fixture.id}/${p.file}`} alt={`Sample photo: ${label(p.angle)}`} />
                  <figcaption>{label(p.angle)}</figcaption>
                </figure>
              ))}
            </div>
            {fixture.credit && <p className="small muted">Photos: <a href={fixture.credit.url} target="_blank" rel="noreferrer">{fixture.credit.by}</a>, {fixture.credit.license}. Plate blurred.</p>}
          </div>
        ) : uploadsOff ? (
          <div className="card stack">
            <b style={{ fontSize: 18 }}>Own photos are off on the public demo</b>
            <p className="muted">This demo uses Google Gemini&apos;s free tier, where Google may keep and review submitted images. So the public site uses sample cars the team approved. Pilot testers get a code from the team.</p>
            {samples}
          </div>
        ) : (
          <div className="card stack">
            <div className="row" style={{ alignItems: "end" }}>
              <div>
                <b style={{ fontSize: 18 }}>Add photos</b>
                <p className="small muted">{mode === "short" ? "Quick check: one front corner, the opposite rear corner, and a close-up of any damage you know about." : "Full walkaround: all 8 outside angles for the most complete condition check."}</p>
              </div>
              <span className="spacer" />
              <div className="seg" role="group" aria-label="Photo set">
                <button aria-pressed={mode === "short"} onClick={() => setMode("short")}>Quick (2–3 photos)</button>
                <button aria-pressed={mode === "full"} onClick={() => setMode("full")}>Full walkaround (8)</button>
              </div>
            </div>
            {cfg?.uploads === "code" && (
              <label className="field" style={{ maxWidth: 320 }}>Pilot code (from the team)<input id="pilot-code" className="input" value={pilotCode} onChange={(e) => setPilotCode(e.target.value)} autoComplete="off" /></label>
            )}
            <div className="row">
              <button className="btn btn-primary" onClick={() => openPicker()} disabled={shots.length >= MAX_PHOTOS}>Choose photos</button>
              <button className="btn btn-ghost" onClick={() => setCamera("explain")} disabled={camera !== "closed" && camera !== "error"}>Take photos</button>
              <span className="small muted">You can pick several at once. Nothing is sent until you press Analyze.</span>
            </div>

            {camera === "explain" && (
              <div className="notice stack">
                <span>Your browser will ask to use the camera. Frames stay on this device until you press Analyze, and the camera turns off when you close this panel.</span>
                <div className="row"><button className="btn btn-primary btn-sm" onClick={startCamera}>Open camera</button><button className="btn btn-ghost btn-sm" onClick={() => setCamera("closed")}>Cancel</button></div>
              </div>
            )}
            {(camera === "starting" || camera === "live") && (
              <div className="camera stack">
                <video ref={video} playsInline muted aria-label="Camera preview" />
                <div className="row">
                  <button className="btn btn-primary" onClick={capture} disabled={camera !== "live"}>Capture</button>
                  <button className="btn btn-ghost" onClick={closeCamera}>Done</button>
                  <span className="small muted">{camera === "starting" ? "Starting the camera…" : `Next view: ${label(autoAssign(shots.map((s) => s.angle), 1, mode)[0])}`}</span>
                </div>
              </div>
            )}
            {camera === "error" && (
              <div className="notice warn row" style={{ alignItems: "center" }}>
                <span>{camErr}</span><span className="spacer" />
                <button className="btn btn-primary btn-sm" onClick={() => { setCamera("closed"); openPicker(); }}>Choose photos instead</button>
              </div>
            )}

            {shots.length > 0 && (
              <div className="photo-tiles">
                {shots.map((s) => (
                  <figure key={s.key} className="tile">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.dataUrl} alt={`Your photo: ${label(s.angle)}`} />
                    <label className="small">View
                      <select className="input" value={s.angle} aria-label="Which view is this?" onChange={(e) => setAngle(s.key, e.target.value as AngleId | "")}>
                        <option value="">Pick a view</option>
                        {(mode === "short" ? SHORT_VIEWS : ANGLES.map((a) => a.id)).map((a) => <option key={a} value={a}>{label(a)}</option>)}
                      </select>
                    </label>
                    <div className="row" style={{ gap: 6 }}>
                      <button className="link-btn small" onClick={() => openPicker(s.key)}>Replace</button>
                      <button className="link-btn small" onClick={() => setShots((cur) => cur.filter((x) => x.key !== s.key))}>Remove</button>
                    </div>
                  </figure>
                ))}
              </div>
            )}

            {shots.length > 0 && mode === "short" && (
              <ul className="checklist small">
                <li className={gaps.front ? "ok" : ""}>{gaps.front ? "✓" : "○"} A front corner</li>
                <li className={gaps.rear ? "ok" : ""}>{gaps.rear ? "✓" : "○"} The opposite rear corner ({label(gaps.wantRear)}){gaps.rear ? "" : ": optional, but without it the rear and that side are marked “not photographed”"}</li>
                <li className={shots.some((s) => s.angle.startsWith("damage")) ? "ok" : ""}>{shots.some((s) => s.angle.startsWith("damage")) ? "✓" : "○"} Close-up of known damage (optional)</li>
              </ul>
            )}
            {shots.length > 0 && mode === "full" && fullMissing.length > 0 && <p className="small muted">Still needed for the full walkaround: {fullMissing.map(label).join(", ")}.</p>}
            {unassigned > 0 && <p className="small" style={{ color: "var(--amber)" }}>Pick a view for each photo, or remove it.</p>}
          </div>
        )}

        {!uploadsOff && (
          <div className="card stack">
            <div className="notice small" role="note">
              {fixture ? (
                <>These are sample photos the team approved; nothing from your device is uploaded. They go to Google&apos;s Gemini API ({cfg?.visionModel ?? "Gemini"}) for the photo review.</>
              ) : (
                <><b>When you press Analyze:</b> your photos are sent to our server and to Google&apos;s Gemini API ({cfg?.visionModel ?? "Gemini"}, free tier) to find visible damage. On the free tier Google may keep them, use them to improve its products, and have people review them; we can&apos;t delete Google&apos;s copy. We keep our copy for 7 days unless we buy the car, and you can delete it any time from your report. Keep faces, house numbers and documents out of frame, and cover the license plate.</>
              )}
            </div>
            {err && <div className="notice err">{err}</div>}
            <div className="row">
              <button className="btn btn-ghost" onClick={() => { stopCamera(); setCamera("closed"); setStage("car"); }}>← Back</button>
              <span className="spacer" />
              <button className="btn btn-primary" disabled={!canAnalyze} onClick={run}>Analyze photos →</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      {bar}
      <div className="card stack">
        <b style={{ fontSize: 18 }}>Building your estimate</b>
        <p className="small muted">This usually takes about 10 seconds.</p>
        <div className="progress-list">
          {steps.map((s) => (
            <div key={s.key} className="progress-item">
              {s.state === "run" ? <span className="spinner" /> : s.state === "ok" ? <span className="ok">✓</span> : s.state === "warn" ? <span style={{ color: "var(--amber)" }}>!</span> : s.state === "err" ? <span className="bad">✕</span> : <span className="muted">·</span>}
              <span>{s.label}</span>
              <span className="small muted">{s.note}</span>
            </div>
          ))}
        </div>
        {err && (
          <div className="notice err">
            {err} <button className="link-btn" onClick={() => { busy.current = false; setProviderDown(false); setStage("photos"); }}>Go back and try again</button>
            {providerDown && fixture && SAVED_RESULTS.includes(fixture.id) && (
              <span style={{ display: "block", marginTop: 8 }}>
                Or <a className="link-btn" href={`/sell/saved-${fixture.id}`}>open the saved demo result</a>. It&apos;s a labeled copy of an earlier run, not a live result.
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
