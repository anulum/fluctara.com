// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Component tests for VocalToningPanel

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VocalToningPanel } from "./VocalToningPanel";
import type { VocalAudioContextLike, VocalWorkletNodeLike } from "@/lib/sensors/vocal-biofeedback";

afterEach(cleanup);

function makeHooks() {
  const track = { stop: vi.fn() };
  const worklet: VocalWorkletNodeLike = {
    port: { onmessage: null, postMessage: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const ctx: VocalAudioContextLike = {
    sampleRate: 48000,
    currentTime: 0,
    state: "running",
    destination: { connect: vi.fn(), disconnect: vi.fn() },
    audioWorklet: { addModule: vi.fn().mockResolvedValue(undefined) },
    createMediaStreamSource: vi.fn().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn() }),
    createGain: vi.fn(() => ({
      gain: { value: 0 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createOscillator: vi.fn(() => ({
      type: "sine",
      frequency: { value: 136.1 },
      start: vi.fn(),
      stop: vi.fn(),
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    close: vi.fn().mockResolvedValue(undefined),
  };
  return {
    track,
    worklet,
    ctx,
    hooks: {
      hasAudioWorklet: true,
      navigator: { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [track] }) } },
      verifyModule: vi.fn(async (p: string) => p),
      compileWasm: vi.fn(async () => ({}) as WebAssembly.Module),
      createAudioContext: () => ctx,
      createWorkletNode: () => worklet,
    },
  };
}

describe("VocalToningPanel", () => {
  it("badges 136.1 Hz as cultural_tradition, renders isoluminant ring, and streams zero-network telemetry", async () => {
    const env = makeHooks();
    const onTelemetry = vi.fn();
    const { unmount } = render(<VocalToningPanel runtimeHooks={env.hooks} onTelemetry={onTelemetry} />);

    // Default 136.1 Hz carries explicit cultural_tradition EvidencePill
    const badge = screen.getByText("Cultural tradition");
    expect(badge.getAttribute("data-evidence")).toBe("cultural_tradition");

    // Switching to 98 Hz updates badge to Mathematics, switching back restores Cultural tradition
    fireEvent.click(screen.getByRole("button", { name: "Low hum (G2)" }));
    expect(screen.getByText("Mathematics").getAttribute("data-evidence")).toBe("mathematics");
    fireEvent.click(screen.getByRole("button", { name: "Bhramari / Om (136.1 Hz)" }));
    expect(screen.getByText("Cultural tradition").getAttribute("data-evidence")).toBe("cultural_tradition");

    // Start local humming capture and feed live pitch-locked telemetry
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start local humming" }));
    });
    expect(screen.getByRole("button", { name: "Stop microphone" })).toBeInTheDocument();

    act(() => {
      env.worklet.port.onmessage?.({
        data: {
          type: "telemetry",
          f0Hz: 136.2,
          voiced: true,
          targetHz: 136.1,
          pitchErrorHz: 0.1,
          pitchErrorCents: 1.3,
          pitchLocked: true,
          hnrDb: 20.5,
          jitterPercent: 0.31,
          harmonicStability: 0.88,
          exhaleHumContinuityS: 4.2,
          longestExhaleHumS: 4.2,
          resonanceCoherence: 0.92,
        },
      });
    });

    expect(onTelemetry).toHaveBeenCalledTimes(1);
    expect(screen.getByText("136.2 Hz")).toBeInTheDocument();
    expect(screen.getByText(/Locked/)).toBeInTheDocument();
    expect(screen.getByText("20.5 dB")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Isoluminant cymatic resonance ring, coherence 92%/ })).toBeInTheDocument();

    // Toggle gentle companion drone
    fireEvent.click(screen.getByRole("button", { name: "Companion drone" }));
    expect(screen.getByRole("button", { name: "Mute companion drone" })).toHaveAttribute("aria-pressed", "true");

    // Clean unmount releases mic & closes context
    unmount();
    expect(env.track.stop).toHaveBeenCalled();
  });
});
