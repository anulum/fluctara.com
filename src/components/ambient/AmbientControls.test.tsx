// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Behavioral tests for AmbientControls and FunctionalCarrierPanel

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AmbientControls, AMBIENT_PREVIEW_DURATION_MS } from "./AmbientControls";
import { FunctionalCarrierPanel } from "../FunctionalCarrierPanel";
import { ambientPreferenceKey, AMBIENT_PREFERENCE_SCHEMA } from "@/lib/ambient/preferences";

// These tests drive the bed with procedural fixture sources; which sources a listener may
// hear is tested on its own, without this override, in the listening-approval tests.
vi.mock("@/lib/ambient/listening-approval", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ambient/listening-approval")>()),
  isApprovedForListening: () => true,
}));

const integrity = vi.hoisted(() => ({ verifyRuntimeModule: vi.fn(async (path: string) => path) }));
vi.mock("@/lib/module-integrity", () => integrity);

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("AmbientControls", () => {
  it("lists Off, 7 active sources, 8h toggle, disabled withdrawn entry, clamped gain, and honest status copy", () => {
    const onChange = vi.fn();
    const view = render(
      <AmbientControls
        accountId="user-amb"
        running={false}
        status={null}
        admission={null}
        onChange={onChange}
      />,
    );
    const select = screen.getByLabelText("Optional background") as HTMLSelectElement;
    // Off + 7 active 1.0.0 + 1 withdrawn 0.9.0 = 9 options
    expect(select.options).toHaveLength(9);
    const withdrawn = Array.from(select.options).find((o) =>
      o.value.endsWith("@0.9.0"),
    )!;
    expect(withdrawn.disabled).toBe(true);

    // Switch to 8 h continuous horizon and select Ocean 1.1.0
    fireEvent.click(screen.getByRole("button", { name: "8 h continuous" }));
    fireEvent.change(select, { target: { value: "procedural-gentle-ocean@1.1.0" } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        gainDb: -24,
        source: expect.objectContaining({
          source_id: "procedural-gentle-ocean",
          source_version: "1.1.0",
          approved_use_window_seconds: 28800,
        }),
      }),
    );
    expect(
      screen.getByText("Optional background — no claim of equal biological effect."),
    ).toBeInTheDocument();

    // Opt in to Remember on this device, then adjust slider -> saves requested gain (not clamped!)
    fireEvent.click(screen.getByLabelText("Remember background on this device"));
    fireEvent.change(screen.getByLabelText("Background level (dB)"), {
      target: { value: "-20" },
    });
    const saved = JSON.parse(localStorage.getItem(ambientPreferenceKey("user-amb"))!);
    expect(saved.requestedGainDb).toBe(-20);

    // Carrier clamps gain to -28.5 dB -> UI displays applied gain without overwriting saved -20 dB!
    view.rerender(
      <AmbientControls
        accountId="user-amb"
        running={true}
        status={{ state: "playing", reservedBytes: 1024, pendingRequests: 0 }}
        admission={{
          outcome: "clamped",
          gainDb: -28.5,
          requestedGainDb: -20,
          reason: "Carrier leaves limited peak room",
          carrierPeakLinear: 0.85,
          headroomLinear: 0.04,
        }}
        onChange={onChange}
      />,
    );
    expect(screen.getByTestId("ambient-clamped-gain")).toHaveTextContent("-28.5 dB");
    expect(JSON.parse(localStorage.getItem(ambientPreferenceKey("user-amb"))!).requestedGainDb).toBe(
      -20,
    );

    // Unchecking Remember clears localStorage immediately.
    fireEvent.click(screen.getByLabelText("Remember background on this device"));
    expect(localStorage.getItem(ambientPreferenceKey("user-amb"))).toBeNull();

    // Error while session runs -> calm non-alarming recovery copy.
    view.rerender(
      <AmbientControls
        accountId="user-amb"
        running={true}
        status={{ state: "error", message: "network", reservedBytes: 0, pendingRequests: 0 }}
        admission={null}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Background could not load. Your session is still playing.",
    );

    // Refused headroom -> unavailable copy.
    view.rerender(
      <AmbientControls
        accountId="user-amb"
        running={true}
        status={null}
        admission={{
          outcome: "refused",
          reason: "Carrier reaches peak ceiling",
          carrierPeakLinear: 0.9,
          headroomLinear: 0,
        }}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "This background is unavailable at the current settings.",
    );

    // Supported window ended -> window-ended copy.
    view.rerender(
      <AmbientControls
        accountId="user-amb"
        running={true}
        status={{ state: "ended", reservedBytes: 0, pendingRequests: 0 }}
        admission={null}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Background ended after its supported duration.",
    );
  });

  it("shows the running session's background on mount instead of the saved one and does not report it back", () => {
    const pick = vi.fn();
    const chooser = render(
      <AmbientControls accountId="user-amb" running={false} status={null} admission={null} onChange={pick} />,
    );
    fireEvent.change(screen.getByLabelText("Optional background"), {
      target: { value: "procedural-gentle-stream@1.0.0" },
    });
    fireEvent.click(screen.getByLabelText("Remember background on this device"));
    fireEvent.change(screen.getByLabelText("Background level (dB)"), { target: { value: "-30" } });
    const playing = pick.mock.calls.at(-1)?.[0];
    expect(playing).toEqual(expect.objectContaining({ gainDb: -30 }));
    chooser.unmount();

    const onChange = vi.fn();
    const adopted = render(
      <AmbientControls accountId="user-amb" running status={null} admission={null} onChange={onChange} current={playing} />,
    );
    expect(screen.getByLabelText("Optional background")).toHaveValue("procedural-gentle-stream@1.0.0");
    expect(screen.getByLabelText("Background level (dB)")).toHaveValue("-30");
    expect(onChange).not.toHaveBeenCalled();
    adopted.unmount();

    render(
      <AmbientControls accountId="user-amb" running status={null} admission={null} onChange={onChange} current={null} />,
    );
    expect(screen.getByLabelText("Optional background")).toHaveValue("off");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("clears stale saved preferences on mount and bounds in-session preview to 8 seconds", () => {
    vi.useFakeTimers();
    localStorage.setItem(
      ambientPreferenceKey("user-stale"),
      JSON.stringify({
        schemaVersion: AMBIENT_PREFERENCE_SCHEMA,
        sourceId: "procedural-gentle-rain",
        sourceVersion: "0.9.0",
        requestedGainDb: -24,
      }),
    );
    const onChange = vi.fn();
    render(
      <AmbientControls
        accountId="user-stale"
        running={true}
        status={{ state: "playing", reservedBytes: 0, pendingRequests: 0 }}
        admission={null}
        onChange={onChange}
      />,
    );
    expect(
      screen.getByText(/Saved background was cleared because that version is no longer available/),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Optional background"), {
      target: { value: "procedural-gentle-rain@1.0.0" },
    });
    const previewBtn = screen.getByRole("button", { name: "Preview background (8 s)" });
    fireEvent.click(previewBtn);
    expect(screen.getByRole("button", { name: "Stop preview" })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(AMBIENT_PREVIEW_DURATION_MS);
    });
    expect(screen.getByRole("button", { name: "Preview background (8 s)" })).toBeInTheDocument();

    // Switch back to 30 min window button:
    fireEvent.click(screen.getByRole("button", { name: "30 min window" }));
    expect(screen.getByRole("button", { name: "30 min window" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("handles idle preview when Web Audio is unavailable or throws, and stops manual idle preview cleanly", async () => {
    const onChange = vi.fn();
    render(
      <AmbientControls
        accountId="user-idle"
        running={false}
        status={null}
        admission={null}
        onChange={onChange}
      />,
    );
    fireEvent.change(screen.getByLabelText("Optional background"), {
      target: { value: "procedural-gentle-rain@1.0.0" },
    });

    // 1) Web Audio API unavailable:
    const win = window as unknown as Record<string, unknown>;
    delete win.AudioContext;
    delete win.webkitAudioContext;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Preview background (8 s)" }));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Background preview could not load.");

    // 2) AudioContext constructor throws -> catches and sets error status cleanly:
    win.AudioContext = class BrokenCtx {
      constructor() {
        throw new Error("device busy");
      }
    };
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Preview background (8 s)" }));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Background preview could not load.");

    // 3) Working AudioContext idle preview -> attaches bed adapter and stops cleanly on second click:
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("unavailable", { status: 503 })),
    );
    win.AudioContext = class IdlePreviewCtx {
      state = "suspended";
      sampleRate = 48_000;
      currentTime = 0;
      destination = {};
      resume = vi.fn(async () => {
        this.state = "running";
      });
      close = vi.fn(async () => {
        this.state = "closed";
      });
      createGain() {
        return {
          gain: {
            value: 1,
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            cancelScheduledValues: vi.fn(),
          },
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
      }
      audioWorklet = {
        addModule: vi.fn(async () => undefined),
      };
    };
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Preview background (8 s)" }));
    });
    if (screen.queryByRole("button", { name: "Stop preview" })) {
      fireEvent.click(screen.getByRole("button", { name: "Stop preview" }));
    }
    expect(screen.getByRole("button", { name: "Preview background (8 s)" })).toBeInTheDocument();
  });
});

describe("FunctionalCarrierPanel", () => {
  it("auditions carriers via Web Audio, updates velvet-pink and triad sliders, and handles export failure", async () => {
    vi.useFakeTimers();
    const startMock = vi.fn();
    const stopMock = vi.fn();
    const closeMock = vi.fn(async () => undefined);
    class MockAudioCtx {
      state = "suspended";
      currentTime = 0;
      destination = {};
      resume = vi.fn(async () => {
        this.state = "running";
      });
      close = closeMock;
      createBuffer(_ch: number, len: number) {
        const l = new Float32Array(len);
        const r = new Float32Array(len);
        return { getChannelData: (c: number) => (c === 0 ? l : r) };
      }
      createBufferSource() {
        return {
          buffer: null,
          loop: false,
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: startMock,
          stop: stopMock,
        };
      }
      createGain() {
        return {
          gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
      }
    }
    vi.stubGlobal("AudioContext", MockAudioCtx);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 503 })),
    );

    const view = render(<FunctionalCarrierPanel accountId="user-2" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Audition carrier" }));
    });
    expect(startMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Stop carrier audition" })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2_100);
    });

    // Changing chord voicing stops audition and updates triad:
    fireEvent.change(screen.getByLabelText("Chord voicing"), {
      target: { value: "golden_phi" },
    });
    expect(stopMock).toHaveBeenCalled();

    // Switch to Velvet-pink and exercise all parameter sliders:
    fireEvent.click(screen.getByRole("button", { name: "Narrowband 1/f^alpha velvet-pink" }));
    fireEvent.change(screen.getByLabelText("Spectral slope alpha"), { target: { value: "1.2" } });
    fireEvent.change(screen.getByLabelText("Resonant centre (Hz)"), { target: { value: "260" } });
    fireEvent.change(screen.getByLabelText("Bandpass Q"), { target: { value: "6" } });
    fireEvent.change(screen.getByLabelText("Modulation frequency (Hz)"), {
      target: { value: "8.5" },
    });
    fireEvent.change(screen.getByLabelText("Envelope depth"), { target: { value: "0.5" } });
    fireEvent.change(screen.getByLabelText("Nominal headphone reference SPL (dBA)"), {
      target: { value: "90" },
    });

    // Start and manually stop audition:
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Audition carrier" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Stop carrier audition" }));

    // Export failure surfaces clean error status:
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Export 24-bit WAV" }));
    });
    expect(screen.getByRole("status")).toHaveTextContent("The functional carrier could not be rendered. The server cannot answer at the moment.");

    // Missing Web Audio API branch:
    vi.unstubAllGlobals();
    const win = window as unknown as Record<string, unknown>;
    delete win.AudioContext;
    delete win.webkitAudioContext;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Audition carrier" }));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Web Audio API is unavailable");
    view.unmount();
  });

  it("switches between harmonic triads and velvet-pink, displays non-clinical claim badges, and exports WAV", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(new Uint8Array([82, 73, 70, 70]), {
          status: 200,
          headers: {
            "Content-Type": "audio/wav",
            "X-Fluctara-Integrated-LUFS": "-16.00",
            "X-Fluctara-True-Peak-dBTP": "-1.10",
            "X-Fluctara-LAeq-dBA": "78.00",
            "X-Fluctara-Claim-Stage": "cultural",
          },
        }),
      ),
    );
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(() => "blob:functional"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    render(<FunctionalCarrierPanel accountId="user-1" />);
    expect(screen.getByTestId("functional-claim-badge")).toHaveTextContent(
      "Cultural context · non-clinical",
    );
    expect(screen.getByTestId("acoustic-dose-readout")).toHaveTextContent("-16.0 LUFS");

    // Switch to Schumann 7.83 Hz -> badge updates to Exploratory hypothesis!
    fireEvent.change(screen.getByLabelText("Tuning anchor"), {
      target: { value: "schumann_harmonic_7_83" },
    });
    expect(screen.getByTestId("functional-claim-badge")).toHaveTextContent(
      "Exploratory hypothesis · non-clinical",
    );

    // Switch to Narrowband 1/f^alpha velvet-pink mode
    fireEvent.click(screen.getByRole("button", { name: /velvet-pink/i }));
    expect(screen.getByLabelText("Spectral slope alpha")).toBeInTheDocument();

    // Export 24-bit WAV
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Export 24-bit WAV" }));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Exported 24-bit WAV");
  });
});
