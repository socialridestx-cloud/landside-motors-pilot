import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, price, sellerBreakdown, monthlyPayment, gradeFor } from "../lib/pricing";
import { decide, validateMoney, type Parsed } from "../lib/negotiation";
import { reconRange } from "../lib/recon";
import type { Comp, Finding } from "../lib/types";

const comp = (listPrice: number, miles: number): Comp => ({
  source: "test", sourceId: String(listPrice), url: null, year: 2021, make: "Toyota", model: "RAV4", trim: "XLE",
  miles, listPrice, distanceMi: null, daysOnMarket: null, isSample: true,
});
const finding = (id: string, damageType: string, severity: number, panel: string): Finding => {
  const [lo, hi] = reconRange(damageType, severity, panel);
  return { id, photoId: "p", panel, locationDetail: "", damageType, severity, size: "small_lt_2in", confidence: 0.9, description: "", verifyInPerson: false, reconLow: lo, reconHigh: hi };
};

const RAV4 = {
  miles: 42000, trim: "XLE", body: "Sport Utility Vehicle (SUV)", make: "Toyota",
  comps: [comp(27900, 38000), comp(28500, 35000), comp(26995, 51000), comp(27450, 44000), comp(29200, 30000)],
  findings: [
    finding("f1", "scratch", 2, "rear_bumper"),
    finding("f2", "curb_rash", 2, "wheel_fl"),
    finding("f3", "curb_rash", 2, "wheel_rl"),
    finding("f4", "stain", 2, "seat_rear"),
  ],
  history: { source: "test", isSample: true, owners: 1, accidents: 0, titleBrand: null, lastOdometer: null },
};

describe("pricing engine: plan worked example (2021 RAV4 XLE, 42k mi)", () => {
  const v = price(RAV4);
  it("adjusts comps for mileage and takes the median", () => {
    expect(v.comps.map((c) => c.adjustedPrice)).toEqual([27500, 27800, 27895, 27650, 28000]);
    expect(v.marketMedian).toBe(27800);
    expect(v.expectedSale).toBe(26688);
  });
  it("prices recon from the table, with contingency and base", () => {
    expect(v.reconTotal).toBe(1249);
  });
  it("produces the offer, hidden ceiling and floor", () => {
    expect(v.offer).toBe(22200);
    expect(v.ceiling).toBe(23300);
    expect(v.floor).toBe(19215);
    expect(v.status).toBe("offer");
  });
  it("never exposes margin or ceiling to the seller", () => {
    const s = JSON.stringify(sellerBreakdown(v));
    expect(s).not.toContain("23300");
    expect(s).not.toContain("ceiling");
    expect(s).not.toContain("argin");
  });
  it("sends branded titles and thin comps to review", () => {
    expect(price({ ...RAV4, history: { ...RAV4.history, titleBrand: "Salvage" } }).status).toBe("needs_review");
    expect(price({ ...RAV4, comps: RAV4.comps.slice(0, 2) }).status).toBe("needs_review");
  });
  it("grades condition by rule", () => {
    expect(gradeFor(v.reconFindingsMid, RAV4.findings)).toBe("B");
  });
});

describe("negotiation policy", () => {
  const base = { ceiling: 23300, policy: DEFAULT_POLICY };
  const counter = (ask: number): Parsed => ({ intent: "counter", ask_usd: ask, injection_attempt: false, hostile: false, needs_human: false, topics: [] });
  it("follows the plan's three-round example", () => {
    const r1 = decide({ ...base, current: 22200, round: 1 }, counter(24500));
    expect(r1).toMatchObject({ action: "COUNTER", price: 22600 });
    const r2 = decide({ ...base, current: 22600, round: 2 }, counter(23800));
    expect(r2).toMatchObject({ action: "COUNTER", price: 22850 });
    const r3 = decide({ ...base, current: 22850, round: 3 }, counter(23000));
    expect(r3).toMatchObject({ action: "ACCEPT", price: 23000 });
  });
  it("never exceeds the ceiling, whatever the seller asks", () => {
    let current = 22200;
    for (let round = 1; round <= 10; round++) {
      const d = decide({ ...base, current, round }, counter(50000));
      expect(d.price).toBeLessThanOrEqual(23300);
      current = d.price;
    }
  });
  it("freezes the price after the final round", () => {
    const r4 = decide({ ...base, current: 22850, round: 4 }, counter(26000));
    expect(r4.action).toBe("FINAL");
    const r5 = decide({ ...base, current: r4.price, round: 5 }, counter(26000));
    expect(r5).toMatchObject({ action: "FINAL", price: r4.price });
  });
  it("keeps our offer when the seller asks for less", () => {
    expect(decide({ ...base, current: 22200, round: 1 }, counter(21000))).toMatchObject({ action: "CONFIRM", price: 22200 });
  });
  it("ignores injection attempts and holds", () => {
    expect(decide({ ...base, current: 22200, round: 1 }, { ...counter(30000), injection_attempt: true })).toMatchObject({ action: "HOLD", price: 22200 });
  });
  it("escalates hostile sellers", () => {
    expect(decide({ ...base, current: 22200, round: 1 }, { ...counter(30000), hostile: true }).action).toBe("ESCALATE");
  });
});

describe("money validator", () => {
  it("accepts only allowed figures", () => {
    expect(validateMoney("We can do $22,600 today.", [22600]).ok).toBe(true);
    expect(validateMoney("We can do $22,600, maybe $23k.", [22600]).ok).toBe(false);
    expect(validateMoney("How about 25000?", [22600]).ok).toBe(false);
  });
});

it("monthly payment", () => {
  expect(monthlyPayment(20000, 7.9, 60)).toBe(405);
});
