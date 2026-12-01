// @vitest-environment jsdom
// Release blockers for photo handling: nothing opens a picker or the camera, and no photo bytes
// leave the device, until the person presses the button that says so.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SellFlow, autoAssign, shortPathGaps } from "../components/SellFlow";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

let fetchMock: ReturnType<typeof vi.fn>;
let getUserMedia: ReturnType<typeof vi.fn>;
const pickerClicks: number[] = [];

beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => {
    if (String(url).startsWith("/api/sell/config")) return new Response(JSON.stringify({ uploads: "open", aiMode: "live", provider: "gemini", visionModel: "gemini-3.5-flash-lite" }));
    return new Response(JSON.stringify({ error: "unexpected" }), { status: 500 });
  });
  vi.stubGlobal("fetch", fetchMock);
  getUserMedia = vi.fn();
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  // Decoding images is a browser job; in tests every file "decodes" to a tiny bitmap.
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 1600, height: 1200 })));
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => "data:image/jpeg;base64,AAAA");
  HTMLInputElement.prototype.click = function () { if (this.type === "file") pickerClicks.push(Date.now()); };
  pickerClicks.length = 0;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const nonConfigCalls = () => fetchMock.mock.calls.filter(([u]) => !String(u).startsWith("/api/sell/config"));

async function fillCar() {
  render(<SellFlow />);
  await act(async () => {});
  fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2017" } });
  // Make / Model comboboxes
  const make = screen.getByRole("combobox", { name: "Make" });
  fireEvent.focus(make); fireEvent.change(make, { target: { value: "toyo" } });
  fireEvent.mouseDown(screen.getByRole("option", { name: "Toyota" }));
  const model = screen.getByRole("combobox", { name: "Model" });
  fireEvent.focus(model); fireEvent.change(model, { target: { value: "rav" } });
  fireEvent.mouseDown(screen.getByRole("option", { name: "RAV4" }));
  fireEvent.change(screen.getByLabelText("ZIP code"), { target: { value: "75235" } });
  fireEvent.change(screen.getByLabelText("Mileage"), { target: { value: "61000" } });
}

describe("vehicle selection", () => {
  it("resets the model when the make changes, and the make when the year no longer has it", async () => {
    await fillCar();
    expect((screen.getByRole("combobox", { name: "Model" }) as HTMLInputElement).value).toBe("RAV4");
    const make = screen.getByRole("combobox", { name: "Make" });
    fireEvent.focus(make); fireEvent.change(make, { target: { value: "maz" } });
    fireEvent.mouseDown(screen.getByRole("option", { name: "Mazda" }));
    expect((screen.getByRole("combobox", { name: "Model" }) as HTMLInputElement).value).toBe("");
    // CX-90 exists only from 2024: picking 2015 afterwards clears it
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2024" } });
    const model = screen.getByRole("combobox", { name: "Model" });
    fireEvent.focus(model); fireEvent.change(model, { target: { value: "cx-90" } });
    fireEvent.mouseDown(screen.getByRole("option", { name: "CX-90" }));
    fireEvent.change(screen.getByLabelText("Year"), { target: { value: "2015" } });
    expect((screen.getByRole("combobox", { name: "Model" }) as HTMLInputElement).value).toBe("");
    expect((screen.getByRole("combobox", { name: "Make" }) as HTMLInputElement).value).toBe("Mazda");
  });
});

describe("photo handling (release blockers)", () => {
  it("does not open a picker, the camera, or send anything on load or on Continue", async () => {
    await fillCar();
    fireEvent.click(screen.getByRole("button", { name: /Continue to photos/ }));
    await act(async () => {});
    expect(pickerClicks).toHaveLength(0);
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(nonConfigCalls()).toHaveLength(0);
  });

  it("uses one multi-select picker without forced camera capture", async () => {
    await fillCar();
    fireEvent.click(screen.getByRole("button", { name: /Continue to photos/ }));
    const input = screen.getByTestId("photo-picker") as HTMLInputElement;
    expect(input.hasAttribute("capture")).toBe(false);
    expect(input.multiple).toBe(true);
    expect(input.accept).toBe("image/*");
    fireEvent.click(screen.getByRole("button", { name: "Choose photos" }));
    expect(pickerClicks).toHaveLength(1);
  });

  it("previews several photos picked at once, lets you remove one, and sends nothing before Analyze", async () => {
    await fillCar();
    fireEvent.click(screen.getByRole("button", { name: /Continue to photos/ }));
    const input = screen.getByTestId("photo-picker") as HTMLInputElement;
    const files = [new File(["a"], "a.jpg", { type: "image/jpeg" }), new File(["b"], "b.jpg", { type: "image/jpeg" }), new File(["c"], "c.jpg", { type: "image/jpeg" })];
    await act(async () => { fireEvent.change(input, { target: { files } }); });
    expect(screen.getAllByRole("img", { name: /Your photo/ })).toHaveLength(3);
    const views = screen.getAllByLabelText("Which view is this?") as HTMLSelectElement[];
    expect(views.map((v) => v.value)).toEqual(["front_left", "rear_right", "damage_1"]);
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[2]);
    expect(screen.getAllByRole("img", { name: /Your photo/ })).toHaveLength(2);
    expect(nonConfigCalls()).toHaveLength(0);
    expect(screen.getByRole("note").textContent).toMatch(/Google.*Gemini.*7 days/s);
  });

  it("asks before opening the camera, and falls back to the file picker when permission is denied", async () => {
    getUserMedia.mockRejectedValue(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
    await fillCar();
    fireEvent.click(screen.getByRole("button", { name: /Continue to photos/ }));
    fireEvent.click(screen.getByRole("button", { name: "Take photos" }));
    expect(getUserMedia).not.toHaveBeenCalled(); // explanation first
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Open camera" })); });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/permission was declined/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Choose photos instead" }));
    expect(pickerClicks).toHaveLength(1);
  });

  it("stops camera tracks when the camera panel closes", async () => {
    const stop = vi.fn();
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop }] });
    HTMLMediaElement.prototype.play = vi.fn(async () => {});
    await fillCar();
    fireEvent.click(screen.getByRole("button", { name: /Continue to photos/ }));
    fireEvent.click(screen.getByRole("button", { name: "Take photos" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Open camera" })); });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(stop).toHaveBeenCalled();
  });

  it("a cancelled picker changes nothing", async () => {
    await fillCar();
    fireEvent.click(screen.getByRole("button", { name: /Continue to photos/ }));
    await act(async () => { fireEvent.change(screen.getByTestId("photo-picker"), { target: { files: [] } }); });
    expect(screen.queryAllByRole("img", { name: /Your photo/ })).toHaveLength(0);
  });
});

describe("short path helpers", () => {
  it("wants the rear corner opposite the front corner", () => {
    expect(shortPathGaps(["front_right"]).wantRear).toBe("rear_left");
    expect(shortPathGaps(["front_left", "rear_right"])).toMatchObject({ front: true, rear: true });
  });
  it("auto-assigns views without duplicates", () => {
    expect(autoAssign(["front_left"], 2, "short")).toEqual(["rear_right", "damage_1"]);
  });
});
