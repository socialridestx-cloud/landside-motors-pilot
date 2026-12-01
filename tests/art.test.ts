// Wiring test for the AI model-preview pipeline: approval → generation → saved asset → team review.
// The image provider is replaced with a stand-in (it returns a tiny PNG), so this proves the
// plumbing, NOT that real generation works. Real generation is checked by scripts/acceptance.mjs.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const provider = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("../lib/ai/client", async (orig) => {
  const real = await orig<typeof import("../lib/ai/client")>();
  return { ...real, gemini: () => ({ models: { generateContent: provider.generateContent } }) };
});
vi.mock("../lib/admin", () => ({ isAdmin: async () => true }));
const afterQueue = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { afterQueue.push(fn); } }));

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "lm-art-"));
process.env.LM_STORE = "files";
process.env.GEMINI_API_KEY = "test-key-not-real";

const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
type Store = typeof import("../lib/store");
let store: Store;

beforeAll(async () => { store = await import("../lib/store"); });

async function reviewCar() {
  return store.put("inventory", {
    id: store.newId("c_"), submissionId: null, source: "seller", vin: null, year: 2026, make: "Mazda", model: "CX-30", trim: "Select", body: "SUV", miles: 9800, color: "white",
    drive: null, engine: null, price: 26195, cost: 21600, grade: "A", photos: [{ url: "/api/photos/p_x.jpg", angle: "front_left", kind: "actual" }], spin: [], findings: [], findingPhotos: {},
    recalls: [], comps: [], marketMedian: 26200, status: "review", photoIsModel: false, highlights: [], createdAt: new Date().toISOString(), art: null,
  } as import("../lib/types").InventoryCar);
}
const post = (body: unknown) => new Request("http://x/api", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
const runAfter = async () => { while (afterQueue.length) await afterQueue.shift()!(); };

describe("AI model-preview pipeline wiring", () => {
  it("approval queues one illustration from the confirmed details; it is saved, then reviewable", async () => {
    provider.generateContent.mockReset()
      .mockRejectedValueOnce(Object.assign(new Error("quota"), { status: 429 })) // first model: no quota
      .mockResolvedValueOnce({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG_1PX } }] } }] });
    const car = await reviewCar();
    const { POST: approve } = await import("../app/api/admin/approve/route");
    const res = await (await approve(post({ carId: car.id }))).json();
    expect(res.status).toBe("available");
    expect(res.art.status).toBe("queued");
    await runAfter();
    const after1 = (await store.get<import("../lib/types").InventoryCar>("inventory", car.id))!;
    expect(after1.art?.status).toBe("ready");
    expect(after1.art?.review).toBe("pending"); // not shown to buyers until approved
    expect(after1.art?.prompt).toMatch(/2026 Mazda CX-30 Select in white/);
    expect(after1.art?.prompt).toMatch(/front three-quarter/i);
    expect(after1.art?.model).toBe("gemini-2.5-flash-image"); // fell back past the no-quota model
    const name = after1.art!.url!.split("/").pop()!;
    expect((await store.readPhoto(name))?.length).toBeGreaterThan(0); // saved per listing
    expect(provider.generateContent).toHaveBeenCalledTimes(2);

    // Generate once: a second approval-style call reuses the stored output.
    const { generateArt } = await import("../lib/art");
    await generateArt(car.id);
    expect(provider.generateContent).toHaveBeenCalledTimes(2);

    const { POST: review } = await import("../app/api/admin/art/route");
    const ok = await (await review(post({ carId: car.id, action: "approve" }))).json();
    expect(ok.art.review).toBe("approved");
    const rej = await (await review(post({ carId: car.id, action: "reject", reason: "wrong trim" }))).json();
    expect(rej.art.review).toBe("rejected");
    expect(rej.art.error).toMatch(/wrong trim/);
  });

  it("when every model is blocked, the listing still goes live and the art records why", async () => {
    provider.generateContent.mockReset().mockRejectedValue(Object.assign(new Error("You exceeded your current quota, check your plan and billing"), { status: 429 }));
    const car = await reviewCar();
    const { POST: approve } = await import("../app/api/admin/approve/route");
    await approve(post({ carId: car.id }));
    await runAfter();
    const c = (await store.get<import("../lib/types").InventoryCar>("inventory", car.id))!;
    expect(c.status).toBe("available");
    expect(c.art?.status).toBe("blocked");
    expect(c.art?.url).toBeNull();
    expect(c.art?.error).toMatch(/paid tier/);
    const { GET } = await import("../app/api/inventory/route");
    expect(JSON.stringify(await (await GET()).json())).toContain(car.id);
  });

  it("regenerate replaces the artwork and sends it back to review", async () => {
    provider.generateContent.mockReset().mockResolvedValue({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG_1PX } }] } }] });
    const car = await reviewCar();
    const { POST: approve } = await import("../app/api/admin/approve/route");
    await approve(post({ carId: car.id }));
    await runAfter();
    const first = (await store.get<import("../lib/types").InventoryCar>("inventory", car.id))!.art!.url;
    const { POST: review } = await import("../app/api/admin/art/route");
    await review(post({ carId: car.id, action: "approve" }));
    await review(post({ carId: car.id, action: "regenerate" }));
    await runAfter();
    const art = (await store.get<import("../lib/types").InventoryCar>("inventory", car.id))!.art!;
    expect(art.status).toBe("ready");
    expect(art.review).toBe("pending");
    expect(art.url).not.toBe(first);
  });
});

describe("Cloudflare Workers AI provider (free plan)", () => {
  it("is used first when configured, sends only the text prompt, and saves the returned image", async () => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acct-test");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "token-test");
    const calls: { url: string; body: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), body: String(init.body) });
      return new Response(JSON.stringify({ success: true, result: { image: PNG_1PX } }), { headers: { "Content-Type": "application/json" } });
    }));
    provider.generateContent.mockReset();
    const car = await reviewCar();
    const { POST: approve } = await import("../app/api/admin/approve/route");
    await approve(post({ carId: car.id }));
    await runAfter();
    const art = (await store.get<import("../lib/types").InventoryCar>("inventory", car.id))!.art!;
    expect(art.status).toBe("ready");
    expect(art.model).toBe("cloudflare:@cf/black-forest-labs/flux-1-schnell");
    expect(art.sourceRefs).toEqual([]);
    expect(calls[0].url).toBe("https://api.cloudflare.com/client/v4/accounts/acct-test/ai/run/@cf/black-forest-labs/flux-1-schnell");
    const body = JSON.parse(calls[0].body);
    expect(Object.keys(body).sort()).toEqual(["prompt", "steps"]); // no image fields
    expect(body.prompt).toMatch(/2026 Mazda CX-30 Select in white/);
    expect(provider.generateContent).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("a used-up free allowance is reported as blocked and the listing stays live", async () => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acct-test");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "token-test");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: false, errors: [{ message: "you have used up your daily free allocation of 10,000 neurons" }] }), { status: 429, headers: { "Content-Type": "application/json" } })));
    provider.generateContent.mockReset().mockRejectedValue(Object.assign(new Error("quota"), { status: 429 }));
    const car = await reviewCar();
    const { POST: approve } = await import("../app/api/admin/approve/route");
    await approve(post({ carId: car.id }));
    await runAfter();
    const c = (await store.get<import("../lib/types").InventoryCar>("inventory", car.id))!;
    expect(c.status).toBe("available");
    expect(c.art?.status).toBe("blocked");
    expect(c.art?.error).toMatch(/resets at 00:00 UTC/);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});

describe("no unintended duplicates", () => {
  it("approving the same car twice generates one illustration", async () => {
    vi.unstubAllEnvs();
    provider.generateContent.mockReset().mockResolvedValue({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG_1PX } }] } }] });
    const car = await reviewCar();
    const { POST: approve } = await import("../app/api/admin/approve/route");
    const first = await approve(post({ carId: car.id }));
    const second = await approve(post({ carId: car.id }));
    expect(first.status).toBe(200);
    expect(second.status).toBe(404); // already listed: nothing new is queued
    await runAfter();
    const { generateArt } = await import("../lib/art");
    await generateArt(car.id); // a retry after success reuses the stored image
    expect(provider.generateContent).toHaveBeenCalledTimes(1);
  });
});
