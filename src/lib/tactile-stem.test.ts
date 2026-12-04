// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for secondary-sink 25–80 Hz somatic tactile stem

import { afterEach, describe, expect, it, vi } from "vitest";
import { MULTICHANNEL_ROUTE_VERSION } from "./channel-route";
import type { Scene } from "./session-plans";
import {
  buildTactileCeilingCurve,
  canRouteTactileStem,
  canSelectAudioOutput,
  deriveTactileStemSpec,
  EMPTY_TACTILE_SCREEN,
  isTactileScreenComplete,
  listTactileOutputSinks,
  promptTactileOutputSink,
  attachDiscreteMultichannelTactileStem,
  canRouteDiscreteMultichannel,
  probeHardwareMaxChannelCount,
  startTactileStem,
  tactileRhythmFromStudioRequest,
  TACTILE_CEILING_CURVE_SAMPLES,
  TACTILE_CEILING_GAIN,
  TACTILE_MAX_HZ,
  TACTILE_MIN_HZ,
  TACTILE_RAMP_S,
  TACTILE_SUBBASS_CARRIER_HZ,
  tactileRhythmFromScene,
  type SinkCapableAudioContext,
  type TactileScreenConfirmation,
  type TactileStemStatus,
} from "./tactile-stem";

const FULL_SCREEN: TactileScreenConfirmation = {
  noPacemakerOrImplant: true,
  noAcuteThrombosis: true,
  notPregnant: true,
  intactContactSkin: true,
};

interface FakeParam extends AudioParam {
  readonly ramps: { value: number; endTime: number }[];
  readonly setValues: { value: number; time: number }[];
  readonly cancels: number[];
  readonly holds: number[];
}

function makeParam(initial = 0, withHold = true): FakeParam {
  const ramps: { value: number; endTime: number }[] = [];
  const setValues: { value: number; time: number }[] = [];
  const cancels: number[] = [];
  const holds: number[] = [];
  const base: Record<string, unknown> = {
    value: initial,
    ramps,
    setValues,
    cancels,
    holds,
    setValueAtTime: vi.fn((value: number, time: number) => {
      base.value = value;
      setValues.push({ value, time });
      return base;
    }),
    linearRampToValueAtTime: vi.fn((value: number, endTime: number) => {
      base.value = value;
      ramps.push({ value, endTime });
      return base;
    }),
    cancelScheduledValues: vi.fn((time: number) => {
      cancels.push(time);
      return base;
    }),
  };
  if (withHold) {
    base.cancelAndHoldAtTime = vi.fn((time: number) => {
      holds.push(time);
      return base;
    });
  }
  return base as unknown as FakeParam;
}

function makeFakeSinkContext(options: {
  state?: AudioContextState;
  currentTime?: number;
  withHold?: boolean;
  withSetSinkId?: boolean;
  rejectSetSinkId?: unknown;
} = {}) {
  const oscillators: {
    type: string;
    frequency: FakeParam;
    connect: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
  }[] = [];
  const gains: {
    gain: FakeParam;
    connect: ReturnType<typeof vi.fn>;
  }[] = [];
  const filters: {
    type: string;
    frequency: FakeParam;
    Q: FakeParam;
    connect: ReturnType<typeof vi.fn>;
  }[] = [];
  const waveShapers: {
    curve: Float32Array | null;
    oversample: OverSampleType;
    connect: ReturnType<typeof vi.fn>;
  }[] = [];
  const withHold = options.withHold ?? true;
  const ctx: Record<string, unknown> = {
    state: options.state ?? "running",
    currentTime: options.currentTime ?? 1.25,
    destination: { maxChannelCount: 2 },
    resume: vi.fn(async () => {
      ctx.state = "running";
    }),
    close: vi.fn(async () => {
      ctx.state = "closed";
    }),
    createOscillator: vi.fn(() => {
      const osc = {
        type: "sine",
        frequency: makeParam(440, withHold),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(osc);
      return osc;
    }),
    createGain: vi.fn(() => {
      const g = {
        gain: makeParam(1, withHold),
        connect: vi.fn(),
      };
      gains.push(g);
      return g;
    }),
    createBiquadFilter: vi.fn(() => {
      const f = {
        type: "lowpass",
        frequency: makeParam(350, withHold),
        Q: makeParam(1, withHold),
        connect: vi.fn(),
      };
      filters.push(f);
      return f;
    }),
    createWaveShaper: vi.fn(() => {
      const ws = {
        curve: null as Float32Array | null,
        oversample: "2x" as OverSampleType,
        connect: vi.fn(),
      };
      waveShapers.push(ws);
      return ws;
    }),
  };
  if (options.withSetSinkId !== false) {
    ctx.setSinkId =
      options.rejectSetSinkId !== undefined
        ? vi.fn().mockRejectedValue(options.rejectSetSinkId)
        : vi.fn().mockResolvedValue(undefined);
  }
  return {
    context: ctx as unknown as SinkCapableAudioContext & { setSinkId?: ReturnType<typeof vi.fn> },
    oscillators,
    gains,
    filters,
    waveShapers,
  };
}

function evalWaveShaper(curve: Float32Array, x: number): number {
  const n = curve.length;
  const pos = ((n - 1) / 2) * (x + 1);
  if (pos <= 0) return curve[0];
  if (pos >= n - 1) return curve[n - 1];
  const idx = Math.floor(pos);
  const frac = pos - idx;
  return (1 - frac) * curve[idx] + frac * curve[idx + 1];
}

afterEach(() => {
  delete document.documentElement.dataset.reduceMotion;
  delete document.documentElement.dataset.tactileOutput;
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => "visible",
  });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("tactile-stem capability, sink discovery and rhythm derivation", () => {
  it("requires all four somatic contraindication checks", () => {
    expect(isTactileScreenComplete(EMPTY_TACTILE_SCREEN)).toBe(false);
    expect(isTactileScreenComplete({ ...FULL_SCREEN, noPacemakerOrImplant: false })).toBe(false);
    expect(isTactileScreenComplete({ ...FULL_SCREEN, noAcuteThrombosis: false })).toBe(false);
    expect(isTactileScreenComplete({ ...FULL_SCREEN, notPregnant: false })).toBe(false);
    expect(isTactileScreenComplete({ ...FULL_SCREEN, intactContactSkin: false })).toBe(false);
    expect(isTactileScreenComplete(FULL_SCREEN)).toBe(true);
  });

  it("detects Chromium setSinkId + enumerateDevices capability and fails closed elsewhere", () => {
    expect(canRouteTactileStem({ mediaDevices: {} })).toBe(false);

    class PlainAudioContext {}
    expect(
      canRouteTactileStem({
        mediaDevices: { enumerateDevices: async () => [] },
        window: { AudioContext: PlainAudioContext } as unknown as Window,
      }),
    ).toBe(false);
    expect(
      canRouteTactileStem({
        mediaDevices: { enumerateDevices: async () => [] },
        window: {} as unknown as Window,
      }),
    ).toBe(false);

    class SinkAudioContext {
      setSinkId() {
        return Promise.resolve();
      }
    }
    expect(
      canRouteTactileStem({
        mediaDevices: { enumerateDevices: async () => [] },
        window: { AudioContext: SinkAudioContext } as unknown as Window,
      }),
    ).toBe(true);
    expect(
      canRouteTactileStem({
        mediaDevices: { enumerateDevices: async () => [] },
        supportsSetSinkId: true,
      }),
    ).toBe(true);
  });

  it("lists only concrete non-default audiooutput sinks and supports selectAudioOutput", async () => {
    expect(await listTactileOutputSinks({})).toEqual([]);
    expect(canSelectAudioOutput({})).toBe(false);
    expect(await promptTactileOutputSink({})).toBeNull();

    const media = {
      enumerateDevices: async () => [
        { kind: "audioinput", deviceId: "mic-1", label: "Microphone" },
        { kind: "audiooutput", deviceId: "", label: "Hidden" },
        { kind: "audiooutput", deviceId: "default", label: "System Default Headphones" },
        { kind: "audiooutput", deviceId: "communications", label: "Communications" },
        { kind: "audiooutput", deviceId: "usb-shaker-1", label: "Dayton Tactile Puck" },
        { kind: "audiooutput", deviceId: "usb-shaker-1", label: "Duplicate" },
        { kind: "audiooutput", deviceId: "usb-dac-2", label: "   " },
      ],
      selectAudioOutput: vi
        .fn()
        .mockResolvedValueOnce({ deviceId: "default", label: "Default" })
        .mockResolvedValueOnce({ deviceId: "subpac-1", label: "  " })
        .mockResolvedValueOnce({ deviceId: "woojer-1", label: "Woojer Vest" }),
    };

    expect(canSelectAudioOutput(media)).toBe(true);
    expect(await listTactileOutputSinks(media)).toEqual([
      { sinkId: "usb-shaker-1", label: "Dayton Tactile Puck" },
      { sinkId: "usb-dac-2", label: "Secondary audio output 2" },
    ]);
    expect(await promptTactileOutputSink(media)).toBeNull();
    expect(await promptTactileOutputSink(media)).toEqual({
      sinkId: "subpac-1",
      label: "Selected tactile output",
    });
    expect(await promptTactileOutputSink(media)).toEqual({
      sinkId: "woojer-1",
      label: "Woojer Vest",
    });
  });

  it("derives 25–80 Hz stems from scenes, vagal modes, sub-25 Hz AM, direct gamma and >80 Hz folding", () => {
    expect(tactileRhythmFromScene(null)).toEqual({ kind: "steady", rhythmHz: null });
    expect(
      tactileRhythmFromScene({
        id: "s1",
        label: "Gamma",
        durationMs: 60_000,
        body: { type: "binaural", carrierHz: 200, beatHz: 40 },
      } as Scene),
    ).toEqual({ kind: "steady", rhythmHz: 40 });
    expect(
      tactileRhythmFromScene({
        id: "s2",
        label: "Iso",
        durationMs: 60_000,
        body: { type: "isochronic", carrierHz: 200, pulseHz: 10 },
      } as Scene),
    ).toEqual({ kind: "steady", rhythmHz: 10 });
    expect(
      tactileRhythmFromScene({
        id: "s3",
        label: "Noise",
        durationMs: 60_000,
        body: { type: "noise", color: "pink" },
      } as Scene),
    ).toEqual({ kind: "steady", rhythmHz: null });

    expect(deriveTactileStemSpec({ kind: "steady", rhythmHz: null })).toBeNull();
    expect(deriveTactileStemSpec({ kind: "steady", rhythmHz: 0 })).toBeNull();
    expect(deriveTactileStemSpec({ kind: "steady", rhythmHz: Number.NaN })).toBeNull();

    const direct = deriveTactileStemSpec({ kind: "steady", rhythmHz: 40 })!;
    expect(direct).toMatchObject({
      carrierHz: 40,
      modulationHz: 0,
      glideHz: 0,
      burstHz: 0,
    });

    const subBass = deriveTactileStemSpec({ kind: "steady", rhythmHz: 6 })!;
    expect(subBass).toMatchObject({
      carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
      modulationHz: 6,
    });
    expect(subBass.carrierHz - subBass.modulationHz).toBeGreaterThanOrEqual(TACTILE_MIN_HZ);
    expect(subBass.carrierHz + subBass.modulationHz).toBeLessThanOrEqual(TACTILE_MAX_HZ);

    const folded = deriveTactileStemSpec({ kind: "steady", rhythmHz: 144 })!;
    expect(folded.carrierHz).toBe(72);

    expect(deriveTactileStemSpec({ kind: "vagal", mode: "anti_stress" })).toMatchObject({
      carrierHz: 26.5,
      glideHz: 1.5,
      glideRateHz: 0.1,
    });
    expect(deriveTactileStemSpec({ kind: "vagal", mode: "anti_inflammatory" })).toMatchObject({
      carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
      modulationHz: 10,
      burstHz: 0.5,
    });
    expect(deriveTactileStemSpec({ kind: "vagal", mode: "low_frequency" })).toMatchObject({
      carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
      modulationHz: 1,
      burstHz: 0,
    });
    expect(deriveTactileStemSpec({ kind: "vagal", mode: "ssp_inspired" })).toMatchObject({
      carrierHz: TACTILE_SUBBASS_CARRIER_HZ,
      modulationHz: 0.1,
      burstHz: 0,
    });
  });
});

describe("startTactileStem WebAudio topology, ceiling, ramps and environmental muting", () => {
  it("fails closed when screening is incomplete, sink is default, setSinkId is missing or setSinkId rejects", async () => {
    await expect(
      startTactileStem({
        sinkId: "usb-1",
        screen: { ...FULL_SCREEN, notPregnant: false },
        rhythm: { kind: "steady", rhythmHz: 40 },
      }),
    ).rejects.toThrow(/four somatic screening items/);

    await expect(
      startTactileStem({
        sinkId: "default",
        screen: FULL_SCREEN,
        rhythm: { kind: "steady", rhythmHz: 40 },
      }),
    ).rejects.toThrow(/dedicated secondary audio output/);

    await expect(
      startTactileStem({
        sinkId: "usb-1",
        screen: FULL_SCREEN,
        rhythm: { kind: "steady", rhythmHz: 40 },
        env: { window: {} as unknown as Window },
      }),
    ).rejects.toThrow(/does not support secondary audio-device routing/);

    const withoutSink = makeFakeSinkContext({ withSetSinkId: false });
    await expect(
      startTactileStem({
        sinkId: "usb-1",
        screen: FULL_SCREEN,
        rhythm: { kind: "steady", rhythmHz: 40 },
        env: { createContext: () => withoutSink.context },
      }),
    ).rejects.toThrow(/does not support secondary audio-device routing/);
    expect(withoutSink.context.close).toHaveBeenCalledOnce();

    const rejectedErr = makeFakeSinkContext({ rejectSetSinkId: new Error("Device disconnected") });
    await expect(
      startTactileStem({
        sinkId: "usb-1",
        screen: FULL_SCREEN,
        rhythm: { kind: "steady", rhythmHz: 40 },
        env: { createContext: () => rejectedErr.context },
      }),
    ).rejects.toThrow(/Device disconnected/);
    expect(rejectedErr.context.close).toHaveBeenCalledOnce();

    const rejectedNonErr = makeFakeSinkContext({ rejectSetSinkId: "raw-fault" });
    await expect(
      startTactileStem({
        sinkId: "usb-1",
        screen: FULL_SCREEN,
        rhythm: { kind: "steady", rhythmHz: 40 },
        env: { createContext: () => rejectedNonErr.context },
      }),
    ).rejects.toThrow("Could not route tactile output to the selected device.");
  });

  it("routes via setSinkId, builds HPF25 + LR4 LPF80, enforces <= -12 dBFS with 12 ms ramps, mutes when tactile output is off or the page is hidden, and ignores reduced motion", async () => {
    vi.useFakeTimers();
    const { context, oscillators, gains, filters, waveShapers } = makeFakeSinkContext({
      state: "suspended",
      currentTime: 2.0,
      withHold: true,
    });
    const statuses: TactileStemStatus[] = [];
    const fakeWin = {
      matchMedia: vi.fn(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    } as unknown as Window;

    const controller = await startTactileStem({
      sinkId: "usb-tactile-1",
      screen: FULL_SCREEN,
      rhythm: { kind: "vagal", mode: "anti_inflammatory" },
      level: 1.5, // clamped to 1.0 -> TACTILE_CEILING_GAIN (-12 dBFS)
      onStatus: (s) => statuses.push(s),
      env: { createContext: () => context, window: fakeWin, document },
    });

    expect(context.setSinkId).toHaveBeenCalledWith("usb-tactile-1");
    expect(context.resume).toHaveBeenCalledOnce();
    expect(filters).toHaveLength(3);
    expect(filters[0].type).toBe("highpass");
    expect(filters[0].frequency.value).toBe(TACTILE_MIN_HZ);
    expect(filters[1].type).toBe("lowpass");
    expect(filters[1].frequency.value).toBe(TACTILE_MAX_HZ);
    expect(filters[2].type).toBe("lowpass");
    expect(filters[2].frequency.value).toBe(TACTILE_MAX_HZ);

    const outputGain = gains.at(-1)!;
    expect(waveShapers).toHaveLength(1);
    const limiter = waveShapers[0];
    expect(limiter.oversample).toBe("none");
    expect(limiter.curve).toBeInstanceOf(Float32Array);
    expect(limiter.curve!.length).toBe(TACTILE_CEILING_CURVE_SAMPLES);
    expect(outputGain.connect).toHaveBeenCalledWith(limiter);
    expect(limiter.connect).toHaveBeenCalledWith(context.destination);

    // Verify the WaveShaper transfer curve enforces |y| <= TACTILE_CEILING_GAIN across AM + LR4 overshoot transients:
    const customEvenRequested = buildTactileCeilingCurve(1024);
    expect(customEvenRequested.length).toBe(1025);
    expect(evalWaveShaper(limiter.curve!, 0)).toBe(0);
    for (const sample of [-2.5, -1.0, -0.45, -0.26, -0.1, 0.1, 0.26, 0.45, 1.0, 2.5]) {
      const shaped = evalWaveShaper(limiter.curve!, sample);
      expect(Math.abs(shaped)).toBeLessThanOrEqual(TACTILE_CEILING_GAIN);
      if (Math.abs(sample) <= 0.24) {
        expect(shaped).toBeCloseTo(sample, 3);
      }
    }

    expect(controller.status()).toMatchObject({
      active: true,
      sinkId: "usb-tactile-1",
      level: 1,
      targetGainLinear: TACTILE_CEILING_GAIN,
      muteReason: null,
    });
    expect(outputGain.gain.ramps.at(-1)).toEqual({
      value: TACTILE_CEILING_GAIN,
      endTime: 2.0 + TACTILE_RAMP_S,
    });
    // When cancelAndHoldAtTime is supported, rampAudioParam must NOT overwrite the held
    // automation value with a stale setValueAtTime(param.value, now) anchor.
    const setValuesBeforeHoldRamp = outputGain.gain.setValues.length;
    const holdsBeforeRamp = outputGain.gain.holds.length;
    controller.setLevel(0.75);
    expect(outputGain.gain.holds.length).toBe(holdsBeforeRamp + 1);
    expect(outputGain.gain.setValues.length).toBe(setValuesBeforeHoldRamp);
    controller.setLevel(1);

    // Updating rhythm to anti_stress (glide), direct 40 Hz, and null (no_rhythm mute).
    controller.setRhythm({ kind: "vagal", mode: "anti_stress" });
    expect(oscillators[0].frequency.value).toBe(26.5);
    controller.setRhythm({ kind: "steady", rhythmHz: 40 });
    expect(oscillators[0].frequency.value).toBe(40);
    controller.setRhythm({ kind: "steady", rhythmHz: null });
    expect(controller.status().muteReason).toBe("no_rhythm");
    expect(controller.status().targetGainLinear).toBe(0);

    controller.setRhythm({ kind: "steady", rhythmHz: 40 });
    controller.setLevel(Number.NaN);
    expect(controller.status().level).toBe(0);
    controller.setLevel(0.5);
    expect(controller.status().targetGainLinear).toBeCloseTo(0.5 * TACTILE_CEILING_GAIN, 8);

    // Visibility hidden -> immediate 12 ms mute; visible -> restored.
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(controller.status().muteReason).toBe("page_hidden");
    expect(controller.status().targetGainLinear).toBe(0);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(controller.status().muteReason).toBeNull();

    // Reduced motion (system or app) governs visual motion only: tactile output keeps playing.
    document.documentElement.dataset.reduceMotion = "true";
    await Promise.resolve();
    expect(fakeWin.matchMedia).not.toHaveBeenCalled();
    expect(controller.status().muteReason).toBeNull();
    expect(controller.status().targetGainLinear).toBeCloseTo(0.5 * TACTILE_CEILING_GAIN, 8);

    // Its own axis switched off -> immediate 12 ms mute; switched back on -> restored.
    document.documentElement.dataset.tactileOutput = "off";
    await Promise.resolve();
    expect(controller.status().muteReason).toBe("tactile_off");
    expect(controller.status().targetGainLinear).toBe(0);
    document.documentElement.dataset.tactileOutput = "on";
    await Promise.resolve();
    expect(controller.status().muteReason).toBeNull();

    // Idempotent stop ramps to 0 over 12 ms, stops oscillators, and closes secondary AudioContext.
    const stop1 = controller.stop();
    const stop2 = controller.stop();
    expect(stop2).toBe(stop1);
    // Late level/rhythm calls after stop are ignored.
    controller.setLevel(0.9);
    await vi.advanceTimersByTimeAsync(20);
    await stop1;
    expect(oscillators.every((o) => o.stop.mock.calls.length === 1)).toBe(true);
    expect(context.close).toHaveBeenCalledOnce();
    expect(statuses.at(-1)?.active).toBe(false);
  });

  it("supports browsers without cancelAndHoldAtTime, default constructor, and non-running context stop", async () => {
    const fallbackCtx = makeFakeSinkContext({ state: "running", withHold: false });
    class GlobalSinkContext {
      setSinkId(sinkId: string) {
        return fallbackCtx.context.setSinkId!(sinkId);
      }
    }
    Object.assign(GlobalSinkContext.prototype, {
      setSinkId: fallbackCtx.context.setSinkId,
    });
    vi.stubGlobal(
      "AudioContext",
      Object.assign(
        function () {
          return fallbackCtx.context;
        },
        { prototype: GlobalSinkContext.prototype },
      ),
    );
    vi.stubGlobal("navigator", {
      mediaDevices: {
        enumerateDevices: async () => [
          { kind: "audiooutput", deviceId: "sink-global", label: "Global Shaker" },
        ],
        selectAudioOutput: async () => ({ deviceId: "sink-global", label: "Global Shaker" }),
      },
    });
    expect(canRouteTactileStem()).toBe(true);
    expect(canSelectAudioOutput()).toBe(true);
    expect(await listTactileOutputSinks()).toEqual([
      { sinkId: "sink-global", label: "Global Shaker" },
    ]);
    expect(await promptTactileOutputSink()).toEqual({
      sinkId: "sink-global",
      label: "Global Shaker",
    });

    const c1 = await startTactileStem({
      sinkId: "sink-global",
      screen: FULL_SCREEN,
      rhythm: { kind: "steady", rhythmHz: 50 },
    });
    expect(fallbackCtx.gains.at(-1)!.gain.cancels.length).toBeGreaterThan(0);
    // Simulate context closed externally before stop() and close() rejecting so safeCloseContext catch runs.
    (fallbackCtx.context as unknown as { state: string }).state = "closed";
    fallbackCtx.context.close = vi.fn().mockRejectedValueOnce(new Error("already closed"));
    await c1.stop();
    expect(fallbackCtx.context.close).toHaveBeenCalled();

    // Minimal document without documentElement skips MutationObserver attachment cleanly.
    const headlessCtx = makeFakeSinkContext();
    const c2 = await startTactileStem({
      sinkId: "sink-global",
      screen: FULL_SCREEN,
      rhythm: { kind: "steady", rhythmHz: 40 },
      env: {
        createContext: () => headlessCtx.context,
        document: {
          visibilityState: "visible",
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        } as unknown as Document,
      },
    });
    await c2.stop();
  });
});

describe("discrete multichannel tactile stem, hardware probe and studio rhythm extraction", () => {
  it("probes hardware maxChannelCount safely and extracts studio rhythm fields", () => {
    expect(probeHardwareMaxChannelCount({ maxChannelCount: 6 })).toBe(6);
    expect(canRouteDiscreteMultichannel({ maxChannelCount: 6 })).toBe(true);
    expect(canRouteDiscreteMultichannel({ maxChannelCount: 2 })).toBe(false);
    expect(probeHardwareMaxChannelCount({ window: {} as Window })).toBe(2);

    const close = vi.fn().mockResolvedValue(undefined);
    const fakeWin = {
      AudioContext: function ProbeCtx() {
        return { destination: { maxChannelCount: 4 }, close };
      },
    } as unknown as Window;
    expect(probeHardwareMaxChannelCount({ window: fakeWin })).toBe(4);
    expect(close).toHaveBeenCalledTimes(1);

    const throwingWin = {
      AudioContext: function BadCtx() {
        throw new Error("no audio hardware");
      },
    } as unknown as Window;
    expect(probeHardwareMaxChannelCount({ window: throwingWin })).toBe(2);

    expect(tactileRhythmFromStudioRequest({ beat_frequency: 10 })).toEqual({ kind: "steady", rhythmHz: 10 });
    expect(tactileRhythmFromStudioRequest({ pulse_hz: 40 })).toEqual({ kind: "steady", rhythmHz: 40 });
    expect(tactileRhythmFromStudioRequest({ color: "pink" })).toEqual({ kind: "steady", rhythmHz: null });
  });

  it("attaches strictly to disjoint discrete merger channels, enforces screen + independent tactile axis, and never closes shared context", async () => {
    const fake = makeFakeSinkContext();
    (fake.context as unknown as { destination: { maxChannelCount: number } }).destination = {
      maxChannelCount: 6,
    };
    const merger = { connect: vi.fn(), disconnect: vi.fn() } as unknown as ChannelMergerNode;
    const route = {
      version: MULTICHANNEL_ROUTE_VERSION,
      totalChannels: 6,
      headphoneChannels: [0, 1] as const,
      tactileChannels: [4, 5] as const,
      pan: 0,
    };

    // Unchecked screen refuses fail-closed.
    expect(() =>
      attachDiscreteMultichannelTactileStem({
        context: fake.context,
        merger,
        route,
        screen: EMPTY_TACTILE_SCREEN,
        rhythm: { kind: "steady", rhythmHz: 40 },
      }),
    ).toThrow(/screening/);

    // Overlapping channels refuse fail-closed.
    expect(() =>
      attachDiscreteMultichannelTactileStem({
        context: fake.context,
        merger,
        route: { ...route, tactileChannels: [1, 3] },
        screen: FULL_SCREEN,
        rhythm: { kind: "steady", rhythmHz: 40 },
      }),
    ).toThrow(/overlap/);

    const statuses: TactileStemStatus[] = [];
    document.documentElement.dataset.reduceMotion = "true";
    document.documentElement.dataset.tactileOutput = "on";

    const ctrl = attachDiscreteMultichannelTactileStem({
      context: fake.context,
      merger,
      route,
      screen: FULL_SCREEN,
      rhythm: { kind: "vagal", mode: "anti_inflammatory" },
      level: 0.8,
      onStatus: (s) => statuses.push(s),
    });

    expect(ctrl.status().active).toBe(true);
    expect(ctrl.status().sinkId).toBe("channels:5-6");
    expect(ctrl.status().routingMode).toBe("discrete-multichannel");
    expect(ctrl.status().muteReason).toBeNull();
    // WaveShaper ceiling node connected exclusively to channels 4 and 5 (never 0 or 1).
    const shaper = fake.waveShapers[0];
    expect(shaper.connect).toHaveBeenCalledWith(merger, 0, 4);
    expect(shaper.connect).toHaveBeenCalledWith(merger, 0, 5);
    expect(shaper.connect).not.toHaveBeenCalledWith(merger, 0, 0);
    expect(shaper.connect).not.toHaveBeenCalledWith(merger, 0, 1);

    // Live updates across level, direct rhythm, and silent null rhythm.
    ctrl.setLevel(0.5);
    expect(ctrl.status().level).toBe(0.5);
    ctrl.setRhythm({ kind: "steady", rhythmHz: 40 });
    expect(ctrl.status().summary).toContain("40 Hz");
    ctrl.setRhythm({ kind: "steady", rhythmHz: null });
    expect(ctrl.status().muteReason).toBe("no_rhythm");
    ctrl.setRhythm({ kind: "steady", rhythmHz: 40 });

    // Independent tactile axis: turning data-tactile-output off mutes immediately.
    document.documentElement.dataset.tactileOutput = "off";
    await new Promise((r) => setTimeout(r, 10));
    expect(ctrl.status().muteReason).toBe("tactile_off");
    document.documentElement.dataset.tactileOutput = "on";
    await new Promise((r) => setTimeout(r, 10));
    expect(ctrl.status().muteReason).toBeNull();

    // Stop ramps down, stops oscillators, disconnects limiter, and NEVER closes shared context.
    await ctrl.stop();
    await ctrl.stop(); // idempotent
    expect(ctrl.status().active).toBe(false);
    expect(fake.context.close).not.toHaveBeenCalled();
    expect(statuses.length).toBeGreaterThan(2);
    document.documentElement.removeAttribute("data-reduce-motion");
    document.documentElement.removeAttribute("data-tactile-output");
  });

  it("cancels a pending setSinkId startup via AbortSignal, closes the context, and creates zero oscillators", async () => {
    let resolveSink!: () => void;
    const sinkDeferred = new Promise<void>((resolve) => {
      resolveSink = resolve;
    });
    const createOscillator = vi.fn();
    const close = vi.fn().mockResolvedValue(undefined);
    const ac = new AbortController();

    const startPromise = startTactileStem({
      sinkId: "silent-transducer-1",
      screen: {
        noPacemakerOrImplant: true,
        noAcuteThrombosis: true,
        notPregnant: true,
        intactContactSkin: true,
      },
      rhythm: { kind: "steady", rhythmHz: 40 },
      signal: ac.signal,
      env: {
        createContext: () =>
          ({
            state: "suspended",
            currentTime: 0,
            setSinkId: vi.fn(() => sinkDeferred),
            resume: vi.fn().mockResolvedValue(undefined),
            close,
            createOscillator,
          }) as unknown as SinkCapableAudioContext,
      },
    });

    ac.abort();
    resolveSink();

    await expect(startPromise).rejects.toMatchObject({ name: "AbortError" });
    expect(createOscillator).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });
});
