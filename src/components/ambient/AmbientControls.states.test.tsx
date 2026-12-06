// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — AmbientControls status states, catalogue refresh and idle preview lifecycle tests
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AmbientStatus } from "@/lib/ambient/controller";
import type { BedAdmission } from "@/lib/ambient/headroom";

// These tests drive the bed with procedural fixture sources; which sources a listener may
// hear is tested on its own, without this override, in the listening-approval tests.
vi.mock("@/lib/ambient/listening-approval", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ambient/listening-approval")>()),
  isApprovedForListening: () => true,
}));

const adapter = vi.hoisted(() => ({ create: vi.fn() }));
const catalogue = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@/lib/ambient/bed-adapter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ambient/bed-adapter")>()),
  createBedAdapter: (...args: unknown[]) => adapter.create(...args),
}));
vi.mock("@/lib/ambient/catalogue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ambient/catalogue")>()),
  fetchAmbientCatalogue: (...args: unknown[]) => catalogue.fetch(...args),
}));

import { PINNED_AMBIENT_CATALOGUE } from "@/lib/ambient/catalogue";
import { AMBIENT_PREFERENCE_SCHEMA, ambientPreferenceKey } from "@/lib/ambient/preferences";
import { AMBIENT_PREVIEW_DURATION_MS, AmbientControls } from "./AmbientControls";

const RAIN = "procedural-gentle-rain@1.0.0";

/** Remember rain at -30 dB for ``account`` so the controls start with it selected. */
function rememberRain(account: string) {
  localStorage.setItem(ambientPreferenceKey(account), JSON.stringify({
    schemaVersion: AMBIENT_PREFERENCE_SCHEMA, sourceId: "procedural-gentle-rain", sourceVersion: "1.0.0", requestedGainDb: -30,
  }));
}

function state() {
  return screen.getByRole("status").getAttribute("data-ambient-state");
}

/** A Web Audio context double whose `close` rejects, as a context already torn down by the browser does. */
function installAudioContext() {
  const created: Array<{ resume: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn>; master: { disconnect: ReturnType<typeof vi.fn> } }> = [];
  class PreviewContext {
    state = "suspended";
    destination = {};
    master = { gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() };
    resume = vi.fn(async () => { this.state = "running"; });
    close = vi.fn(async () => { throw new Error("already closing"); });
    constructor() { created.push(this); }
    createGain() { return this.master; }
  }
  vi.stubGlobal("AudioContext", PreviewContext);
  return created;
}

beforeEach(() => {
  localStorage.clear();
  adapter.create.mockReset();
  catalogue.fetch.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AmbientControls status states", () => {
  it("derives every state from the player's status and admission", () => {
    rememberRain("acct-states");
    const props = { accountId: "acct-states", onChange: vi.fn() };
    const view = render(<AmbientControls {...props} running={false} status={null} admission={null} />);
    expect((screen.getByLabelText("Optional background") as HTMLSelectElement).value).toBe(RAIN);
    expect(state()).toBe("off");
    const cases: Array<[Partial<{ paused: boolean }>, AmbientStatus | null, BedAdmission | null, string]> = [
      [{}, null, null, "preparing"],
      [{}, { state: "buffering", reservedBytes: 0, pendingRequests: 1 }, null, "preparing"],
      [{}, { state: "playing", reservedBytes: 0, pendingRequests: 0 }, null, "playing"],
      [{ paused: true }, { state: "playing", reservedBytes: 0, pendingRequests: 0 }, null, "paused"],
      [{}, { state: "interrupted", reservedBytes: 0, pendingRequests: 0 }, null, "paused"],
      [{}, { state: "error", message: "network", reservedBytes: 0, pendingRequests: 0 }, null, "recovering"],
      [{}, { state: "ended", reservedBytes: 0, pendingRequests: 0 }, null, "window-ended"],
      [{}, { state: "error", message: "output no longer preserves channel identity", reservedBytes: 0, pendingRequests: 0 }, null, "unavailable"],
      [{}, null, { outcome: "refused", reason: "no headroom under the carrier", carrierPeakLinear: 0.9, headroomLinear: 0 }, "unavailable"],
    ];
    for (const [extra, status, admission, expected] of cases) {
      view.rerender(<AmbientControls {...props} running {...extra} status={status} admission={admission} />);
      expect(state()).toBe(expected);
    }
    view.rerender(<AmbientControls {...props} running status={{ state: "error", reservedBytes: 0, pendingRequests: 0 }} admission={null} />);
    expect(screen.getByRole("status").textContent).toBe("Background could not load. Your session is still playing.");
  });

  it("shows a switch while the player still reports the previous background", () => {
    rememberRain("acct-switch");
    const playing: AmbientStatus = { state: "playing", reservedBytes: 0, pendingRequests: 0 };
    const view = render(<AmbientControls accountId="acct-switch" running status={playing} admission={null} onChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Optional background"), { target: { value: "procedural-gentle-forest@1.0.0" } });
    expect(state()).toBe("switching");
    expect(screen.getByRole("status").textContent).toBe("Switching optional background…");
    view.rerender(<AmbientControls accountId="acct-switch" running status={{ ...playing }} admission={null} onChange={vi.fn()} />);
    expect(state()).toBe("playing");
  });

  it("turns the background off, keeps level and memory changes without a source, and drops a preview on seek", () => {
    rememberRain("acct-off");
    const onChange = vi.fn();
    const view = render(<AmbientControls accountId="acct-off" running={false} status={null} admission={null} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Optional background"), { target: { value: "off" } });
    expect(onChange).toHaveBeenLastCalledWith(null);
    fireEvent.change(screen.getByLabelText("Background level (dB)"), { target: { value: "-36" } });
    expect(onChange).toHaveBeenLastCalledWith(null);
    // The remembered preference keeps memory on, so both changes are stored without a source.
    expect(JSON.parse(localStorage.getItem(ambientPreferenceKey("acct-off")) as string)).toMatchObject({ sourceId: null, requestedGainDb: -36 });
    fireEvent.click(screen.getByLabelText("Remember background on this device"));
    expect(localStorage.getItem(ambientPreferenceKey("acct-off"))).toBeNull();
    view.rerender(<AmbientControls accountId="acct-off" running={false} seeking status={null} admission={null} onChange={onChange} />);
    expect(state()).toBe("off");
  });

  it("keeps nothing on the device without an account", () => {
    const onChange = vi.fn();
    render(<AmbientControls accountId={undefined} running={false} status={null} admission={null} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Optional background"), { target: { value: RAIN } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ source: expect.objectContaining({ source_id: "procedural-gentle-rain" }) }));
    expect(localStorage.length).toBe(0);
  });
});

describe("AmbientControls catalogue refresh", () => {
  it("applies refreshed lifecycles and ignores failures and answers after unmount", async () => {
    catalogue.fetch.mockResolvedValueOnce(PINNED_AMBIENT_CATALOGUE.map((entry) => (entry.key === RAIN ? { ...entry, lifecycle: "withdrawn" } : entry)));
    const first = render(<AmbientControls accountId="acct-catalogue" running={false} status={null} admission={null} onChange={vi.fn()} refreshCatalogueOnMount />);
    await act(async () => {});
    const option = Array.from((screen.getByLabelText("Optional background") as HTMLSelectElement).options).find((item) => item.value === RAIN);
    expect(option?.disabled).toBe(true);
    first.unmount();
    catalogue.fetch.mockRejectedValueOnce(new Error("offline"));
    const second = render(<AmbientControls accountId="acct-catalogue" running={false} status={null} admission={null} onChange={vi.fn()} refreshCatalogueOnMount />);
    await act(async () => {});
    second.unmount();
    let answer!: (value: unknown) => void;
    catalogue.fetch.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const third = render(<AmbientControls accountId="acct-catalogue" running={false} status={null} admission={null} onChange={vi.fn()} refreshCatalogueOnMount />);
    const signal = catalogue.fetch.mock.calls[2][0] as AbortSignal;
    third.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => { answer(PINNED_AMBIENT_CATALOGUE); });
    expect(catalogue.fetch).toHaveBeenCalledTimes(3);
  });
});

describe("AmbientControls idle preview", () => {
  it("plays through the bed adapter, follows its status and releases everything after 8 s or a second click", async () => {
    vi.useFakeTimers();
    const contexts = installAudioContext();
    let report: (status: AmbientStatus) => void = () => undefined;
    const bed = { attach: vi.fn().mockResolvedValue(undefined), dispose: vi.fn() };
    adapter.create.mockImplementation((_ctx: unknown, _config: unknown, onStatus: (status: AmbientStatus) => void) => {
      report = onStatus;
      return bed;
    });
    rememberRain("acct-preview");
    render(<AmbientControls accountId="acct-preview" running={false} status={null} admission={null} onChange={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Preview background (8 s)" })); });
    expect(contexts[0].resume).toHaveBeenCalled();
    expect(bed.attach).toHaveBeenCalled();
    act(() => report({ state: "playing", reservedBytes: 0, pendingRequests: 0 }));
    expect(state()).toBe("playing");
    await act(async () => { await vi.advanceTimersByTimeAsync(AMBIENT_PREVIEW_DURATION_MS); });
    expect(bed.dispose).toHaveBeenCalledTimes(1);
    expect(contexts[0].master.disconnect).toHaveBeenCalled();
    expect(contexts[0].close).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Preview background (8 s)" })).toBeTruthy();
    // A status from the finished preview no longer changes anything.
    act(() => report({ state: "error", message: "late", reservedBytes: 0, pendingRequests: 0 }));
    expect(state()).toBe("off");

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Preview background (8 s)" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Stop preview" })); });
    expect(bed.dispose).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Preview background (8 s)" })).toBeTruthy();
  });

  it("ignores a bed that fails only after the preview was stopped", async () => {
    installAudioContext();
    let fail!: (reason: Error) => void;
    const bed = { attach: vi.fn(() => new Promise<void>((_resolve, reject) => { fail = reject; })), dispose: vi.fn() };
    adapter.create.mockReturnValue(bed);
    rememberRain("acct-late");
    render(<AmbientControls accountId="acct-late" running={false} status={null} admission={null} onChange={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Preview background (8 s)" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Stop preview" })); });
    await act(async () => { fail(new Error("worklet")); });
    expect(state()).toBe("off");
    expect(screen.getByRole("button", { name: "Preview background (8 s)" })).toBeTruthy();
  });

  it("reports a preview whose bed cannot attach and closes its context", async () => {
    const contexts = installAudioContext();
    const bed = { attach: vi.fn().mockRejectedValue(new Error("worklet")), dispose: vi.fn() };
    adapter.create.mockReturnValue(bed);
    rememberRain("acct-fail");
    render(<AmbientControls accountId="acct-fail" running={false} status={null} admission={null} onChange={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Preview background (8 s)" })); });
    expect(bed.dispose).toHaveBeenCalled();
    expect(contexts[0].close).toHaveBeenCalled();
    expect(state()).toBe("recovering");
    expect(screen.getByRole("status").textContent).toBe("Background preview could not load.");
  });

  it("closes the audio context without attaching when stopped while resume is pending", async () => {
    let finishResume!: () => void;
    const contexts = installAudioContext();
    const orig = (window as unknown as { AudioContext: new () => unknown }).AudioContext;
    (window as unknown as { AudioContext: unknown }).AudioContext = function MockPendingResume() {
      const instance = new (orig as new () => { state: string; resume: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> })();
      instance.resume = vi.fn(() => new Promise<void>((resolve) => { finishResume = resolve; }));
      return instance;
    };
    const bed = { attach: vi.fn(), dispose: vi.fn() };
    adapter.create.mockReturnValue(bed);
    rememberRain("acct-resume-cancel");
    render(<AmbientControls accountId="acct-resume-cancel" running={false} status={null} admission={null} onChange={vi.fn()} />);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Preview background (8 s)" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Stop preview" })); });
    await act(async () => { finishResume(); });
    expect(contexts[0].close).toHaveBeenCalledTimes(1);
    expect(bed.attach).not.toHaveBeenCalled();

    // Also cover the already-closed context branch when resume finishes after cancellation.
    let finishResumeClosed!: () => void;
    (window as unknown as { AudioContext: unknown }).AudioContext = function MockClosedAfterResume() {
      const instance = new (orig as new () => { state: string; resume: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> })();
      instance.resume = vi.fn(() => new Promise<void>((resolve) => {
        finishResumeClosed = () => { instance.state = "closed"; resolve(); };
      }));
      return instance;
    };
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Preview background (8 s)" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Stop preview" })); });
    await act(async () => { finishResumeClosed(); });
    expect(contexts[1].close).not.toHaveBeenCalled();
  });
});
