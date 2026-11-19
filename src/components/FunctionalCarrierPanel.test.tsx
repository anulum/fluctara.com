// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — FunctionalCarrierPanel audition lifecycle and server export tests
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ render: vi.fn() }));
vi.mock("@/lib/functional-carriers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/functional-carriers")>()),
  renderServerFunctionalCarrierWav: (...args: unknown[]) => server.render(...args),
}));

import { FunctionalCarrierPanel } from "./FunctionalCarrierPanel";

/** A Web Audio double; `stopThrows` mimics a source the browser already stopped. */
function installContext(options: { state: string; closeRejects: boolean; stopThrows: boolean }) {
  const made: Array<{ state: string; close: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn> }> = [];
  class CarrierContext {
    state = options.state;
    currentTime = 0;
    destination = {};
    resume = vi.fn(async () => undefined);
    close = vi.fn(async () => {
      if (options.closeRejects) throw new Error("closing");
    });
    constructor() { made.push(this); }
    createBuffer(_channels: number, length: number) { const data = new Float32Array(length); return { getChannelData: () => data }; }
    createBufferSource() {
      return {
        buffer: null, loop: false, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(),
        stop: vi.fn(() => { if (options.stopThrows) throw new DOMException("already stopped", "InvalidStateError"); }),
      };
    }
    createGain() { return { gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }; }
  }
  vi.stubGlobal("AudioContext", CarrierContext);
  return made;
}

function message() {
  return screen.getByRole("status").textContent;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  server.render.mockReset();
});

describe("FunctionalCarrierPanel audition", () => {
  it("refreshes the live dose every two seconds and survives a stopped source and a closed context", async () => {
    vi.useFakeTimers();
    const first = installContext({ state: "closed", closeRejects: false, stopThrows: true });
    render(<FunctionalCarrierPanel accountId="acct-carrier" />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Audition carrier" })); });
    expect(first[0].resume).not.toHaveBeenCalled();
    expect(message()).toContain("Auditioning functional carrier");
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(screen.getByText(/Cumulative \d+ s observed/)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Stop carrier audition" })); });
    expect(first[0].close).not.toHaveBeenCalled();
    expect(message()).toBe("Functional carrier audition stopped.");

    const second = installContext({ state: "running", closeRejects: true, stopThrows: false });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Audition carrier" })); });
    // Switching the mode stops the audition; a context that refuses to close is left to the browser.
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Narrowband 1/f^alpha velvet-pink" })); });
    expect(second[0].close).toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Harmonic binaural triad" })); });
    expect(screen.getByRole("button", { name: "Harmonic binaural triad" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("FunctionalCarrierPanel export", () => {
  it("revokes the previous file on a second export and reports a failure that is not an Error", async () => {
    const urls = ["blob:first", "blob:second"];
    const created = vi.fn(() => urls.shift() as string);
    const revoked = vi.fn();
    URL.createObjectURL = created;
    URL.revokeObjectURL = revoked;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    server.render.mockResolvedValue({ blob: new Blob(["wav"]), integratedLufs: -16, truePeakDbtp: -1.2, estimatedLaeqDba: 78, claimStage: "cultural" });
    render(<FunctionalCarrierPanel accountId="acct-export" />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Export 24-bit WAV" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Export 24-bit WAV" })); });
    expect(revoked).toHaveBeenCalledWith("blob:first");
    expect(message()).toBe("Exported 24-bit WAV (-16.0 LUFS · -1.2 dBTP).");
    server.render.mockRejectedValueOnce("gateway timeout");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Export 24-bit WAV" })); });
    expect(message()).toBe("Server WAV export failed.");
  });
});
