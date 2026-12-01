// @vitest-environment jsdom
// Regressions added for the capstone finish: lookup failure, kept entries, provider-down fallback,
// thin comps, card links, and private (pending/rejected) illustrations.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SellFlow } from "../components/SellFlow";
import { CarTile } from "../components/CarTile";
import { CarGallery } from "../components/CarGallery";
import { price } from "../lib/pricing";
import type { Comp, InventoryCar } from "../lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));

const RAV4_MANIFEST = { label: "Damaged 2017 Toyota RAV4 Hybrid (2 photos)", note: "n", details: { zip: "75235", year: "2017", make: "Toyota", model: "RAV4", mileage: "61000" }, photos: [{ angle: "front_right", file: "front_right.jpg" }] };
let routes: Record<string, () => Response>;
beforeEach(() => {
  sessionStorage.clear();
  routes = {
    "/api/sell/config": () => new Response(JSON.stringify({ uploads: "off", aiMode: "live", provider: "gemini", visionModel: "gemini-3.5-flash-lite" })),
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const key = Object.keys(routes).find((k) => String(url).startsWith(k));
    return key ? routes[key]() : new Response(JSON.stringify({ error: "x" }), { status: 500 });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("seller intake", () => {
  it("a failed VIN lookup explains itself and keeps everything entered", async () => {
    routes["/api/sell/vehicle"] = () => new Response(JSON.stringify({ ok: false, unavailable: true, message: "The VIN lookup (NHTSA) isn't responding right now. Pick the year, make and model below instead; we'll keep your VIN." }));
    render(<SellFlow />);
    await act(async () => {});
    fireEvent.change(screen.getByLabelText("ZIP code"), { target: { value: "75235" } });
    fireEvent.change(screen.getByLabelText(/VIN/), { target: { value: "JTMRJREV0HD000000" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Look up" })); });
    expect(screen.getByText(/isn't responding/)).toBeTruthy();
    expect((screen.getByLabelText(/VIN/) as HTMLInputElement).value).toBe("JTMRJREV0HD000000");
    expect((screen.getByLabelText("ZIP code") as HTMLInputElement).value).toBe("75235");
  });

  it("typed entries come back if the seller leaves the page and returns", async () => {
    const first = render(<SellFlow />);
    await act(async () => {});
    fireEvent.change(screen.getByLabelText("ZIP code"), { target: { value: "75201" } });
    fireEvent.change(screen.getByLabelText("Mileage"), { target: { value: "42000" } });
    first.unmount();
    render(<SellFlow />);
    await act(async () => {});
    expect((screen.getByLabelText("ZIP code") as HTMLInputElement).value).toBe("75201");
    expect((screen.getByLabelText("Mileage") as HTMLInputElement).value).toBe("42000");
  });
});

describe("AI provider down on the sample car", () => {
  it("explains the failure and offers the labeled saved result instead of a misleading estimate", async () => {
    routes["/demo/rav4/manifest.json"] = () => new Response(JSON.stringify(RAV4_MANIFEST));
    routes["/api/sell/demo"] = () => new Response(JSON.stringify({ id: "s_1", photos: [{ angle: "front_right", photoId: "p_1" }] }));
    routes["/api/sell/analyze"] = () => new Response(JSON.stringify({ error: "503 from provider" }), { status: 502 });
    routes["/api/sell/analyze-photo"] = () => new Response(JSON.stringify({ error: "503" }), { status: 502 });
    const finalize = vi.fn(() => new Response("{}"));
    routes["/api/sell/finalize"] = finalize;
    render(<SellFlow />);
    await act(async () => {});
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Damaged 2017 RAV4" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Analyze photos/ })); });
    expect(screen.getByText(/isn't responding right now/)).toBeTruthy();
    const link = screen.getByRole("link", { name: /saved demo result/ });
    expect(link.getAttribute("href")).toBe("/sell/saved-rav4");
    expect(screen.getByText(/not a live result/)).toBeTruthy();
    expect(finalize).not.toHaveBeenCalled();
  });
});

const comp = (i: number): Comp => ({ source: "t", sourceId: `c${i}`, url: null, year: 2017, make: "Toyota", model: "RAV4", trim: null, miles: 60000, listPrice: 18000 + i * 100, distanceMi: 10, daysOnMarket: 10, isSample: true });
describe("pricing with thin comps", () => {
  it("fewer than 3 comparable listings means no instant offer", () => {
    const v = price({ miles: 61000, trim: null, body: "suv", make: "Toyota", comps: [comp(1), comp(2)], findings: [], history: null });
    expect(v.status).toBe("needs_review");
    expect(v.reviewReasons.join(" ")).toMatch(/Fewer than 3 comparable listings/);
  });
  it("no comps at all also goes to a person", () => {
    expect(price({ miles: 61000, trim: null, body: "suv", make: "Toyota", comps: [], findings: [], history: null }).status).toBe("needs_review");
  });
});

const car = (over: Partial<InventoryCar> = {}): Omit<InventoryCar, "cost"> => ({
  id: "c_abc", submissionId: "s", source: "seller", vin: null, year: 2026, make: "Mazda", model: "CX-30", trim: null, body: "SUV", miles: 9800, color: "white", drive: null, engine: null,
  price: 26195, grade: "A", photos: [{ url: "/p1.jpg", angle: "front_left", kind: "actual" }], spin: [], findings: [], findingPhotos: {}, recalls: [], comps: [], marketMedian: null,
  status: "available", photoIsModel: false, highlights: [], createdAt: "", art: null, ...over,
});
describe("buyer cards and illustrations", () => {
  it("the whole card (photo and title) opens that vehicle's page", () => {
    render(<CarTile car={car()} />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/cars/c_abc");
    expect(link.querySelector("img")).toBeTruthy();
    expect(link.textContent).toContain("2026 Mazda CX-30");
  });
  it("pending and rejected illustrations stay private; approved ones are labeled", () => {
    const art = { status: "ready" as const, review: "pending" as const, url: "/api/photos/art.jpg", prompt: "", model: "cloudflare:@cf/black-forest-labs/flux-1-schnell", sourceRefs: [], error: null, attempts: 1, createdAt: "", updatedAt: "" };
    for (const review of ["pending", "rejected"] as const) {
      const r = render(<CarGallery car={car({ art: { ...art, review } })} />);
      expect(screen.queryByText(/AI-generated illustration/)).toBeNull();
      r.unmount();
      const t = render(<CarTile car={car({ photos: [], art: { ...art, review } })} />);
      expect(t.container.innerHTML).not.toContain("art.jpg");
      t.unmount();
    }
    render(<CarGallery car={car({ art: { ...art, review: "approved" } })} />);
    fireEvent.click(screen.getByRole("button", { name: /AI-generated illustration/ }));
    expect(screen.getByRole("dialog").textContent).toMatch(/Not a photo of this car/);
  });
});
