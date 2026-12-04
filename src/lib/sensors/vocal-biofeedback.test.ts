// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for local vocal toning and Bhramari WASM biofeedback driver

import { describe, expect, it, vi } from "vitest";
import { ModuleIntegrityError } from "@/lib/module-integrity";
import {
  clampVocalTargetHz,
  isVocalBiofeedbackSupported,
  parseVocalTelemetry,
  startVocalBiofeedbackSession,
  VOCAL_DRONE_MAX_GAIN,
  VOCAL_PITCH_PRESETS,
  VOCAL_WASM_URL,
  VOCAL_WORKLET_URL,
  type VocalAudioContextLike,
  type VocalWorkletNodeLike,
} from "./vocal-biofeedback";

function makeFakeHooks() {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  const posted: unknown[] = [];
  const worklet: VocalWorkletNodeLike = {
    port: { onmessage: null, postMessage: (m) => posted.push(m) },
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const gains: Array<{ gain: { value: number; setValueAtTime: ReturnType<typeof vi.fn>; cancelScheduledValues: ReturnType<typeof vi.fn>; linearRampToValueAtTime: ReturnType<typeof vi.fn> }; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = [];
  const oscs: Array<{ type: string; frequency: { value: number; setValueAtTime: ReturnType<typeof vi.fn>; cancelScheduledValues: ReturnType<typeof vi.fn>; linearRampToValueAtTime: ReturnType<typeof vi.fn> }; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = [];
  const ctx: VocalAudioContextLike = {
    sampleRate: 48000,
    currentTime: 1.5,
    state: "suspended",
    destination: { connect: vi.fn(), disconnect: vi.fn() },
    audioWorklet: { addModule: vi.fn().mockResolvedValue(undefined) },
    resume: vi.fn().mockResolvedValue(undefined),
    createMediaStreamSource: vi.fn().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn() }),
    createGain: vi.fn(() => {
      const g = {
        gain: {
          value: 1,
          setValueAtTime: vi.fn(),
          cancelScheduledValues: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      gains.push(g);
      return g;
    }),
    createOscillator: vi.fn(() => {
      const o = {
        type: "sine",
        frequency: {
          value: 0,
          setValueAtTime: vi.fn(),
          cancelScheduledValues: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
        },
        start: vi.fn(),
        stop: vi.fn(),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      oscs.push(o);
      return o;
    }),
    close: vi.fn().mockResolvedValue(undefined),
  };
  const fakeMod = {} as WebAssembly.Module;
  return {
    track,
    posted,
    worklet,
    gains,
    oscs,
    ctx,
    getUserMedia,
    hooks: {
      hasAudioWorklet: true,
      navigator: { mediaDevices: { getUserMedia } },
      verifyModule: vi.fn(async (p: string) => `/_next/static/worklets${p}`),
      compileWasm: vi.fn(async () => fakeMod),
      createAudioContext: () => ctx,
      createWorkletNode: vi.fn(() => worklet),
    },
  };
}

describe("vocal biofeedback driver and contracts", () => {
  it("tags 136.1 Hz Bhramari / Om reference strictly as cultural_tradition", () => {
    const om = VOCAL_PITCH_PRESETS.find((p) => Math.abs(p.hz - 136.1) < 0.01);
    expect(om).toBeDefined();
    expect(om?.evidence).toBe("cultural_tradition");
    expect(clampVocalTargetHz(40)).toBe(55);
    expect(clampVocalTargetHz(900)).toBe(600);
    expect(clampVocalTargetHz(Number.NaN)).toBe(136.1);
  });

  it("parses valid scalar telemetry and rejects malformed payloads", () => {
    const ok = parseVocalTelemetry({
      type: "telemetry",
      f0Hz: 136.05,
      voiced: true,
      targetHz: 136.1,
      pitchErrorHz: -0.05,
      pitchErrorCents: -0.6,
      pitchLocked: true,
      hnrDb: 21.4,
      jitterPercent: 0.25,
      harmonicStability: 0.91,
      exhaleHumContinuityS: 3.2,
      longestExhaleHumS: 4.1,
      resonanceCoherence: 0.95,
    });
    expect(ok?.pitchLocked).toBe(true);
    expect(parseVocalTelemetry(null)).toBeNull();
    expect(parseVocalTelemetry({ type: "other" })).toBeNull();
    expect(parseVocalTelemetry({ type: "telemetry", f0Hz: Number.NaN })).toBeNull();
  });

  it("verifies both modules, performs zero network calls during capture, and bounds companion drone", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const env = makeFakeHooks();
    const ticks: unknown[] = [];

    const res = await startVocalBiofeedbackSession({
      ...env.hooks,
      targetHz: 136.1,
      onTelemetry: (t) => ticks.push(t),
    });
    expect(res.status).toBe("connected");
    if (res.status !== "connected") return;

    expect(env.hooks.verifyModule).toHaveBeenCalledWith(VOCAL_WORKLET_URL, undefined);
    expect(env.hooks.verifyModule).toHaveBeenCalledWith(VOCAL_WASM_URL, undefined);
    expect(env.gains[0].gain.value).toBe(0); // Mic loopback muted!

    // Emit live scalar telemetry, update target pitch, toggle bounded drone, verify zero fetch calls.
    env.worklet.port.onmessage?.({
      data: {
        type: "telemetry",
        f0Hz: 136.1,
        voiced: true,
        targetHz: 136.1,
        pitchErrorHz: 0,
        pitchErrorCents: 0,
        pitchLocked: true,
        hnrDb: 22,
        jitterPercent: 0.2,
        harmonicStability: 0.9,
        exhaleHumContinuityS: 2.0,
        longestExhaleHumS: 2.0,
        resonanceCoherence: 0.96,
      },
    });
    expect(ticks).toHaveLength(1);

    res.session.setDrone(true);
    expect(env.oscs).toHaveLength(2);
    expect(env.gains[1].gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      VOCAL_DRONE_MAX_GAIN,
      expect.any(Number),
    );
    res.session.setTargetHz(65);
    expect(env.posted).toContainEqual({ type: "target", targetHz: 65 });
    res.session.reset();
    expect(env.posted).toContainEqual({ type: "reset" });
    res.session.setDrone(false);
    expect(fetchSpy).not.toHaveBeenCalled();

    await res.session.stop();
    expect(env.posted).toContainEqual({ type: "stop" });
    expect(env.track.stop).toHaveBeenCalledTimes(1);
    expect(env.ctx.close).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });

  it("refuses tampered modules, unsupported environments, and AbortSignal cancellation", async () => {
    expect(isVocalBiofeedbackSupported({ navigator: {}, hasAudioWorklet: false })).toBe(false);
    const unsup = await startVocalBiofeedbackSession({
      navigator: {},
      hasAudioWorklet: false,
      onTelemetry: vi.fn(),
    });
    expect(unsup.status).toBe("error");

    const env = makeFakeHooks();
    const tampered = await startVocalBiofeedbackSession({
      ...env.hooks,
      verifyModule: vi.fn().mockRejectedValue(new ModuleIntegrityError("/vocal-biofeedback-worklet.js", "mismatch")),
      onTelemetry: vi.fn(),
    });
    expect(tampered).toEqual({
      status: "error",
      message: "Refused unverified vocal biofeedback runtime module.",
    });
    expect(env.getUserMedia).not.toHaveBeenCalled();

    const ctrl = new AbortController();
    ctrl.abort();
    const aborted = await startVocalBiofeedbackSession({
      ...env.hooks,
      signal: ctrl.signal,
      onTelemetry: vi.fn(),
    });
    expect(aborted.status).toBe("aborted");
  });
});
