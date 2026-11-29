// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — AcousticBreathPanel opt-in, mid-startup unmount teardown & SensorBus tests
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createLocalAcousticBreathBus,
  type BreathWorkletNodeLike,
} from "@/lib/sensors/acoustic-breath";
import { AcousticBreathPanel } from "./AcousticBreathPanel";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const passthroughVerify = async (path: string) => path;

describe("AcousticBreathPanel", () => {
  it("disables enable button with explicit note when AudioWorklet/mic is unsupported", () => {
    render(<AcousticBreathPanel runtimeHooks={{ navigator: {}, hasAudioWorklet: false }} />);
    expect(screen.getByRole("note").textContent).toMatch(/AudioWorklet/i);
    expect(screen.getByRole("button", { name: "Enable Acoustic Breath Sensor" })).toBeDisabled();
  });

  it("shows permission-denied alert when microphone access is rejected", async () => {
    render(
      <AcousticBreathPanel
        runtimeHooks={{
          navigator: {
            mediaDevices: {
              getUserMedia: async () => {
                throw new Error("Mic blocked");
              },
            },
          },
          createAudioContext: vi.fn(),
          createWorkletNode: vi.fn(),
          verifyWorkletModule: passthroughVerify,
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Enable Acoustic Breath Sensor" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/Mic blocked/);
    });
  });

  it("tears down microphone tracks and AudioContext when unmounted while addModule is still pending", async () => {
    const trackStop = vi.fn();
    const close = vi.fn().mockResolvedValue(undefined);
    let resolveAddModule!: () => void;
    const addModulePromise = new Promise<void>((res) => {
      resolveAddModule = res;
    });
    const createWorkletNode = vi.fn();
    const bus = createLocalAcousticBreathBus();

    const { unmount } = render(
      <AcousticBreathPanel
        sensorBus={bus}
        runtimeHooks={{
          navigator: {
            mediaDevices: {
              getUserMedia: async () => ({ getTracks: () => [{ stop: trackStop }] }),
            },
          },
          createAudioContext: () => ({
            sampleRate: 48000,
            destination: { connect: vi.fn(), disconnect: vi.fn() },
            audioWorklet: { addModule: () => addModulePromise },
            createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
            createGain: () => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }),
            close,
          }),
          createWorkletNode,
          verifyWorkletModule: passthroughVerify,
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Enable Acoustic Breath Sensor" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Cancel Startup" })).toBeVisible();
    });

    // Unmount before addModule resolves (simulating route navigation away from /breathe).
    unmount();
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveAddModule();
      await addModulePromise;
    });
    expect(createWorkletNode).not.toHaveBeenCalled();
    expect(bus.latest()).toBeNull();
  });

  it("publishes canonical frames to the local SensorBus and clears on Stop", async () => {
    const trackStop = vi.fn();
    const close = vi.fn().mockResolvedValue(undefined);
    const worklet: BreathWorkletNodeLike = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      port: { onmessage: null, postMessage: vi.fn() },
    };
    const onBreathFrame = vi.fn();
    const onStopped = vi.fn();
    const bus = createLocalAcousticBreathBus();
    const busSeen: string[] = [];
    const unsub = bus.subscribe((ev) => busSeen.push(ev ? ev.frame.frame_id : "cleared"));

    const { unmount } = render(
      <AcousticBreathPanel
        sensorBus={bus}
        onBreathFrame={onBreathFrame}
        onStopped={onStopped}
        runtimeHooks={{
          navigator: {
            mediaDevices: {
              getUserMedia: async () => ({ getTracks: () => [{ stop: trackStop }] }),
            },
          },
          createAudioContext: () => ({
            sampleRate: 48000,
            destination: { connect: vi.fn(), disconnect: vi.fn() },
            audioWorklet: { addModule: async () => undefined },
            createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
            createGain: () => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }),
            close,
          }),
          createWorkletNode: () => worklet,
          verifyWorkletModule: passthroughVerify,
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Enable Acoustic Breath Sensor" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Stop Acoustic Sensor" })).toBeVisible();
    });

    act(() => {
      worklet.port.onmessage!({
        data: {
          type: "breath_frame",
          frame: 96000,
          timestampSec: 2.0,
          envelopeRms: 0.08,
          breathRateBpm: 6.0,
          phaseRad: 0.6,
          snrDb: 13.5,
          quality: 0.93,
          valid: true,
          reason: "locked",
          trustClass: "tier2_macro_control",
        },
      });
    });

    const box = screen.getByTestId("acoustic-breath-telemetry");
    expect(box.textContent).toContain("6.0 bpm");
    expect(box.textContent).toContain("Tier-2");
    expect(box.textContent).toContain("inhale");
    expect(onBreathFrame).toHaveBeenCalledTimes(1);
    expect(bus.latest()?.frame.frame_id).toBe("browser:acoustic-breath:1");

    act(() => {
      worklet.port.onmessage!({
        data: {
          type: "breath_frame",
          frame: 98400,
          timestampSec: 2.05,
          envelopeRms: 0.99,
          breathRateBpm: 0,
          phaseRad: 0,
          snrDb: -20,
          quality: 0,
          valid: false,
          reason: "input_clipped",
          trustClass: "tier3_observational",
        },
      });
    });
    expect(box.textContent).toContain("Tier-3");
    expect(box.textContent).toContain("Input clipped");

    fireEvent.click(screen.getByRole("button", { name: "Stop Acoustic Sensor" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Enable Acoustic Breath Sensor" })).toBeVisible();
    });
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(bus.latest()).toBeNull();
    expect(onStopped).toHaveBeenCalled();
    expect(busSeen).toContain("browser:acoustic-breath:1");
    expect(busSeen[busSeen.length - 1]).toBe("cleared");
    unsub();
    unmount();
  });
});
