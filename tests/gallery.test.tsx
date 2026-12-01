// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CarGallery } from "../components/CarGallery";
import type { InventoryCar } from "../lib/types";

afterEach(cleanup);
const base: Omit<InventoryCar, "cost"> = {
  id: "c1", submissionId: null, source: "seed", vin: null, year: 2025, make: "Nissan", model: "Kicks", trim: "SV", body: "SUV", miles: 9100, color: "Black",
  drive: null, engine: null, price: 19695, grade: "A", photos: [], spin: [], findings: [], findingPhotos: {}, recalls: [], comps: [], marketMedian: null,
  status: "available", photoIsModel: true, highlights: [], createdAt: "", art: null,
  mediaNote: "Photo removed: the licensed photo we had shows a 2027 Kicks, not a 2025.",
};

describe("buyer gallery with missing media", () => {
  it("shows a neutral placeholder and the mismatch note when no verified photo exists", () => {
    render(<CarGallery car={base} />);
    expect(screen.getByText("No photo available")).toBeTruthy();
    expect(screen.getByText(/2027 Kicks, not a 2025/)).toBeTruthy();
    expect(screen.queryByText(/drag/i)).toBeNull();
  });

  it("says so when there are no interior photos, and has no drag prompt without a walkaround", () => {
    const car = { ...base, source: "seller" as const, photoIsModel: false, mediaNote: null, photos: [{ url: "/a.jpg", angle: "front_left", kind: "actual" as const }] };
    render(<CarGallery car={car} />);
    fireEvent.click(screen.getByRole("tab", { name: /Interior/ }));
    expect(screen.getByText(/No interior photos of this car yet/)).toBeTruthy();
    expect(screen.queryByText(/walkaround/i)).toBeNull();
  });

  it("keeps the AI illustration separate and labeled, and only after team approval", () => {
    const art = { status: "ready" as const, review: "pending" as const, url: "/api/photos/art_c1.png", prompt: "", model: "m", sourceRefs: [], error: null, attempts: 1, createdAt: "", updatedAt: "" };
    const { unmount } = render(<CarGallery car={{ ...base, art }} />);
    expect(screen.queryByText(/AI-generated illustration/)).toBeNull();
    unmount();
    render(<CarGallery car={{ ...base, art: { ...art, review: "approved" } }} />);
    fireEvent.click(screen.getByRole("button", { name: /AI-generated illustration/ }));
    expect(screen.getByRole("dialog").textContent).toMatch(/AI-generated illustration/);
  });

  it("opens each finding on its exact photo", () => {
    const car = { ...base, source: "seller" as const, photoIsModel: false, mediaNote: null, photos: [{ url: "/p1.jpg", angle: "front", kind: "actual" as const }], findingPhotos: { p1: "/p1.jpg" },
      findings: [{ id: "f1", photoId: "p1", panel: "hood", damageType: "dent", severity: 3, description: "Dent on hood", verifyInPerson: false, bbox: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 } }] };
    render(<CarGallery car={car} />);
    fireEvent.click(screen.getByRole("tab", { name: /Condition/ }));
    fireEvent.click(screen.getByRole("button", { name: /dent on the hood/i }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe("/p1.jpg");
    expect(dialog.textContent).toMatch(/Dent on hood/);
  });
});
