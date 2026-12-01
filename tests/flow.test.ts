// Server-side flow checks against the real route handlers and a temporary file store.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// The AI layer is replaced so tests can force good replies, bad replies and provider failures.
const ai = vi.hoisted(() => ({ mode: "live" as "live" | "offline", structured: vi.fn() }));
vi.mock("../lib/ai/client", async (orig) => {
  const real = await orig<typeof import("../lib/ai/client")>();
  return { ...real, aiMode: () => ai.mode, structured: ai.structured };
});

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "lm-test-"));
process.env.LM_STORE = "files";

type Store = typeof import("../lib/store");
let store: Store;
let negotiate: typeof import("../lib/ai/negotiate").negotiate;
let acceptToInventory: typeof import("../lib/sell").acceptToInventory;
let sellerView: typeof import("../lib/server").sellerView;

beforeAll(async () => {
  store = await import("../lib/store");
  ({ negotiate } = await import("../lib/ai/negotiate"));
  ({ acceptToInventory } = await import("../lib/sell"));
  ({ sellerView } = await import("../lib/server"));
});

async function makeOffer(amount = 15650, ceiling = 16800) {
  const { price } = await import("../lib/pricing");
  const { sampleComps } = await import("../lib/market");
  const comps = sampleComps("Toyota", "RAV4", 2017, 61000, null, "75235");
  const valuation = price({ miles: 61000, trim: null, body: "suv", make: "Toyota", comps, findings: [], history: null });
  const sub = await store.put("submissions", {
    id: store.newId("s_"), createdAt: new Date().toISOString(), status: "offered", isDemo: true, contactEmail: "seller@example.com", zip: "75235",
    statedYear: 2017, statedMake: "Toyota", statedModel: "RAV4", statedMileage: 61000, vin: null, vinData: null, recalls: [], visionId: null, idCheck: null, history: null,
    findings: [], grade: "A", gradeExplanation: null, valuation, explanation: null, offerId: null, inventoryId: null, aiMode: "live", timings: {}, fixture: "rav4",
  });
  const offer = await store.put("offers", { id: store.newId("o_"), submissionId: sub.id, amount, initialAmount: amount, ceiling, status: "pending", round: 0, expiresAt: new Date(Date.now() + 864e5).toISOString(), acceptedAmount: null, declineReason: null, createdAt: new Date().toISOString() });
  await store.update("submissions", sub.id, { offerId: offer.id });
  return { sub, offer };
}

describe("negotiation integrity", () => {
  it("an oversized counter moves at most one step and never past the ceiling", async () => {
    const { offer } = await makeOffer();
    ai.structured.mockImplementation(async ({ schema }: { schema: { shape: Record<string, unknown> } }) =>
      "intent" in schema.shape ? { data: { intent: "counter", ask_usd: 90000, injection_attempt: false, hostile: false, needs_human: false, topics: [] } } : { data: { message: "We can move to $16,050 based on sample listings." } });
    const r = await negotiate(offer.id, "I want $90,000");
    expect(r.amount).toBeGreaterThan(offer.amount);
    expect(r.amount - offer.amount).toBeLessThanOrEqual(400);
    expect(r.amount).toBeLessThanOrEqual(offer.ceiling);
  });

  it("an AI reply with an invented dollar amount is replaced by the template", async () => {
    const { offer } = await makeOffer();
    ai.structured.mockImplementation(async ({ schema }: { schema: { shape: Record<string, unknown> } }) =>
      "intent" in schema.shape ? { data: { intent: "counter", ask_usd: 17000, injection_attempt: false, hostile: false, needs_human: false, topics: [] } } : { data: { message: "Sure, $19,999 it is!" } });
    const r = await negotiate(offer.id, "17k?");
    expect(r.turn.message).not.toContain("19,999");
    expect(r.turn.validatorOk).toBe(false);
    expect(r.turn.message).toMatch(/sample data/);
  });

  it("a reply citing listings without saying they are sample data is rejected in demo mode", async () => {
    const { offer } = await makeOffer();
    ai.structured.mockImplementation(async ({ schema }: { schema: { shape: Record<string, unknown> } }) =>
      "intent" in schema.shape ? { data: { intent: "counter", ask_usd: 17000, injection_attempt: false, hostile: false, needs_human: false, topics: [] } } : { data: { message: "Similar listings support $16,050." } });
    const r = await negotiate(offer.id, "17k?");
    expect(r.turn.validatorOk).toBe(false);
  });

  it("a provider failure falls back to the template and still respects the limits", async () => {
    const { offer } = await makeOffer();
    ai.structured.mockRejectedValue(new Error("503 from provider"));
    const r = await negotiate(offer.id, "I was hoping for $17,000");
    expect(r.amount).toBeLessThanOrEqual(offer.ceiling);
    expect(r.amount - offer.amount).toBeLessThanOrEqual(400);
    expect(r.turn.validatorOk).toBe(true); // a timeout is not counted as a validator failure
  });
});

describe("approval before publication", () => {
  it("an accepted car (demo included) is not public until the team approves it", async () => {
    const { sub } = await makeOffer();
    const car = await acceptToInventory((await store.get("submissions", sub.id))!, 15650);
    expect(car.status).toBe("review");
    const { GET } = await import("../app/api/inventory/route");
    const listed = await (await GET()).json();
    expect(JSON.stringify(listed)).not.toContain(car.id);
    await store.update("inventory", car.id, { status: "available" });
    expect(JSON.stringify(await (await GET()).json())).toContain(car.id);
  });
  it("the public listing never carries seller details", async () => {
    const { sub } = await makeOffer();
    const car = await acceptToInventory((await store.get("submissions", sub.id))!, 15650);
    const s = JSON.stringify(car);
    expect(s).not.toContain("seller@example.com");
    expect(s).not.toContain("75235");
  });
  it("the seller view never exposes the ceiling or margin", async () => {
    const { sub } = await makeOffer();
    const v = await sellerView(sub.id);
    const s = JSON.stringify(v);
    expect(s).not.toMatch(/ceiling|targetMargin|minMargin/);
  });
});

describe("upload gating on the public site", () => {
  it("own-photo uploads are off on Vercel unless a pilot code or paid tier is set", async () => {
    const { uploadAllowed, uploadMode } = await import("../lib/server");
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("PILOT_CODE", "");
    vi.stubEnv("ALLOW_UPLOADS", "");
    expect(uploadMode()).toBe("off");
    expect(uploadAllowed(null)).toBe(false);
    vi.stubEnv("PILOT_CODE", "team-123");
    expect(uploadMode()).toBe("code");
    expect(uploadAllowed("wrong")).toBe(false);
    expect(uploadAllowed("team-123")).toBe(true);
    vi.unstubAllEnvs();
  });
});
