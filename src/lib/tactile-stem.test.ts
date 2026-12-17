// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for secondary-sink 25–80 Hz somatic tactile stem

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MULTICHANNEL_ROUTE_VERSION } from "./channel-route";
import type { Scene } from "./session-plans";
import {
  buildTactileCeilingCurve,
  canRouteTactileStem,
  canSelectAudioOutput,
  computeEffectiveTactileBand,
  createTactileDoseLimiter,
  deriveTactileStemSpec,
  EMPTY_TACTILE_SCREEN,
  getTactileTransducerProfile,
  ISO_2631_CALIBRATED_AUTHORITY,
  ISO_2631_PROXY_AUTHORITY,
  ISO_5349_CALIBRATED_AUTHORITY,
  ISO_5349_PROXY_AUTHORITY,
  isTactileScreenComplete,
  listTactileOutputSinks,
  listTactileTransducerProfiles,
  promptTactileOutputSink,
  attachDiscreteMultichannelTactileStem,
  canRouteDiscreteMultichannel,
  probeHardwareMaxChannelCount,
  startTactileStem,
  tactileRhythmFromStudioRequest,
  TACTILE_CEILING_CURVE_SAMPLES,
  TACTILE_CEILING_GAIN,
  TACTILE_DOSE_PROCESSOR_NAME,
  TACTILE_DOSE_WASM_PATH,
  TACTILE_DOSE_WORKLET_PATH,
  TACTILE_MAX_HZ,
  TACTILE_MIN_HZ,
  TACTILE_RAMP_S,
  TACTILE_SUBBASS_CARRIER_HZ,
  TACTILE_TRANSDUCER_PROFILES,
  tactileRhythmFromScene,
  type SinkCapableAudioContext,
  type TactileDoseLimiter,
  type TactileDoseReport,
  type TactileScreenConfirmation,
  type TactileStemStatus,
} from "./tactile-stem";

const FULL_SCREEN: TactileScreenConfirmation = {
  noPacemakerOrImplant: true,
  noAcuteThrombosis: true,
  notPregnant: true,
  intactContactSkin: true,
};

/** A dose limiter double whose node records its connections and whose reports the test drives. */
function makeDoseLimiter(
  options: { weighting?: "iso_2631_wk" | "iso_5349_wh"; calibrationMS2PerFs?: number | null } = {},
) {
  let listener: ((report: TactileDoseReport) => void) | null = null;
  const node = { connect: vi.fn(), disconnect: vi.fn() };
  const limiter = {
    node: node as unknown as AudioNode,
    weighting: options.weighting ?? "iso_2631_wk",
    calibrationMS2PerFs: options.calibrationMS2PerFs ?? null,
    setCap: vi.fn(),
    onReport: (next: (report: TactileDoseReport) => void) => {
      listener = next;
    },
    stop: vi.fn(),
  } satisfies TactileDoseLimiter;
  return {
    limiter,
    node,
    report(taper: number): void {
      listener?.({
        status: taper >= 1 ? "nominal" : taper > 0 ? "tapering" : "limit_reached",
        taper,
        framesCounted: 4800,
        weightedA8Fs: 0.01,
        estimatedA8MS2: null,
        authority: "digital_iso2631_weighted_proxy_not_calibrated_vibrometer",
      });
    },
  };
}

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

    const dose = makeDoseLimiter();
    const controller = await startTactileStem({
      sinkId: "usb-tactile-1",
      screen: FULL_SCREEN,
      rhythm: { kind: "vagal", mode: "anti_inflammatory" },
      level: 1.5, // clamped to 1.0 -> TACTILE_CEILING_GAIN (-12 dBFS)
      onStatus: (s) => statuses.push(s),
      env: { createContext: () => context, window: fakeWin, document, createDoseLimiter: async () => dose.limiter },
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
    expect(limiter.connect).toHaveBeenCalledWith(dose.node);
    expect(dose.node.connect).toHaveBeenCalledWith(context.destination);
    expect(limiter.connect).not.toHaveBeenCalledWith(context.destination);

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
    expect(dose.limiter.stop).toHaveBeenCalledOnce();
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
      env: { createDoseLimiter: async () => makeDoseLimiter().limiter },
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
        createDoseLimiter: async () => makeDoseLimiter().limiter,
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
        doseLimiter: makeDoseLimiter().limiter,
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
        doseLimiter: makeDoseLimiter().limiter,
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

    const dose = makeDoseLimiter();
    const ctrl = attachDiscreteMultichannelTactileStem({
      doseLimiter: dose.limiter,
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
    // The ceiling feeds the dose limiter, which alone feeds channels 4 and 5 (never 0 or 1).
    const shaper = fake.waveShapers[0];
    expect(shaper.connect).toHaveBeenCalledWith(dose.node);
    expect(shaper.connect).not.toHaveBeenCalledWith(merger, 0, 4);
    expect(dose.node.connect).toHaveBeenCalledWith(merger, 0, 4);
    expect(dose.node.connect).toHaveBeenCalledWith(merger, 0, 5);
    expect(dose.node.connect).not.toHaveBeenCalledWith(merger, 0, 0);
    expect(dose.node.connect).not.toHaveBeenCalledWith(merger, 0, 1);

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
    expect(dose.node.disconnect).toHaveBeenCalled();
    expect(dose.limiter.stop).toHaveBeenCalledOnce();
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

describe("calibrated transducer profiles, single physiological-safety scale point, ISO vibration dose and Shokz air+bone routing", () => {
  it("publishes all 17 primary-source profiles with explicit unknown provenance and [25, 80] Hz / -12 dBFS bounds", () => {
    const profiles = listTactileTransducerProfiles();
    expect(profiles).toHaveLength(17);
    expect(Object.keys(TACTILE_TRANSDUCER_PROFILES)).toHaveLength(17);

    const independentCeiling = Math.pow(10, -12 / 20);
    for (const p of profiles) {
      expect(getTactileTransducerProfile(p.profileId.toUpperCase())).toBe(p);
      expect(p.effectiveMinHz).toBeGreaterThanOrEqual(25);
      expect(p.effectiveMaxHz).toBeLessThanOrEqual(80);
      expect(p.effectiveMinHz).toBeLessThan(p.effectiveMaxHz);
      expect(p.ceilingDbfs).toBeLessThanOrEqual(-12);
      expect(p.ceilingGain).toBeCloseTo(independentCeiling, 12);
      expect(p.resonanceNotchGainDb).toBeLessThanOrEqual(0);
      expect(p.primarySource.length).toBeGreaterThan(0);

      for (const scalar of [
        p.publishedMinHz,
        p.publishedMaxHz,
        p.resonanceHz,
        p.resonanceQ,
        p.impedanceOhm,
        p.continuousPowerW,
        p.transducerCount,
        p.excursionLimitMm,
        p.sensitivityMS2PerFs,
        p.airSensitivityDb,
        p.boneSensitivityDb,
        p.airBoneDelayDeltaMs,
      ]) {
        if (scalar.provenance === "unknown") {
          expect(scalar.value).toBeNull();
          expect(scalar.source).toBe("unpublished_by_manufacturer");
        } else {
          expect(scalar.value).not.toBeNull();
          expect(scalar.source).not.toBe("unpublished_by_manufacturer");
        }
      }
    }

    // Explicitly unpublished vendors keep null/unknown fields and safe [25, 80] Hz envelope.
    const sensiks = getTactileTransducerProfile("sensiks_pod");
    expect(sensiks.publishedMinHz.provenance).toBe("unknown");
    expect(sensiks.publishedMinHz.value).toBeNull();
    expect(sensiks.effectiveMinHz).toBe(25);
    expect(sensiks.effectiveMaxHz).toBe(80);

    const freyja = getTactileTransducerProfile("razer_freyja");
    expect(freyja.transducerCount.value).toBe(6);
    expect(freyja.publishedMinHz.provenance).toBe("unknown");
    expect(freyja.resonanceHz.provenance).toBe("unknown");

    // Published in-band resonances get passive -3 dB notches; ButtKicker LFE 9 Hz is below 25 Hz.
    expect(getTactileTransducerProfile("dayton_bst_1").resonanceNotchHz).toBe(30);
    expect(getTactileTransducerProfile("dayton_bst_1").resonanceNotchGainDb).toBe(-3);
    expect(getTactileTransducerProfile("dayton_tt25_8").resonanceNotchHz).toBe(40);
    expect(getTactileTransducerProfile("buttkicker_lfe").resonanceHz.value).toBe(9);
    expect(getTactileTransducerProfile("buttkicker_lfe").resonanceNotchHz).toBeNull();

    // Shokz OpenRun Pro 2 publishes dual sensitivities but not air-vs-bone delay delta.
    const shokz = getTactileTransducerProfile("shokz_openrun_pro_2");
    expect(shokz.supportsAirBoneRouting).toBe(true);
    expect(shokz.airSensitivityDb.value).toBe(96);
    expect(shokz.boneSensitivityDb.value).toBe(101.3);
    expect(shokz.airBoneDelayDeltaMs.provenance).toBe("unknown");

    expect(computeEffectiveTactileBand(null, null)).toEqual([25, 80]);
    expect(computeEffectiveTactileBand(35, 70)).toEqual([35, 70]);
    expect(() => getTactileTransducerProfile("unknown_shaker")).toThrow(/Unknown tactile transducer/);
  });

  it("scales monotonically downward through the single physiological-safety scale point and validates Shokz air+bone routing", async () => {
    const fake = makeFakeSinkContext();
    const delays: { delayTime: FakeParam; connect: ReturnType<typeof vi.fn> }[] = [];
    const origCreateBiquad = fake.context.createBiquadFilter;
    (fake.context as unknown as Record<string, unknown>).createBiquadFilter = vi.fn(() => {
      const f = origCreateBiquad() as unknown as Record<string, unknown>;
      f.gain = makeParam(0, true);
      return f;
    });
    (fake.context as unknown as Record<string, unknown>).createDelay = vi.fn(() => {
      const d = { delayTime: makeParam(0, true), connect: vi.fn() };
      delays.push(d);
      return d;
    });

    // Reject air+bone routing on non-bone profile and out-of-range bone params.
    await expect(
      startTactileStem({
        sinkId: "usb-1",
        screen: FULL_SCREEN,
        rhythm: { kind: "steady", rhythmHz: 40 },
        profileId: "dayton_bst_1",
        boneConduction: { boneDelayMs: 2 },
        env: { createContext: () => fake.context, createDoseLimiter: async () => makeDoseLimiter().limiter },
      }),
    ).rejects.toThrow(/air\+bone/);

    await expect(
      startTactileStem({
        sinkId: "usb-1",
        screen: FULL_SCREEN,
        rhythm: { kind: "steady", rhythmHz: 40 },
        profileId: "shokz_openrun_pro_2",
        boneConduction: { boneDelayMs: 25 },
        env: { createContext: () => fake.context, createDoseLimiter: async () => makeDoseLimiter().limiter },
      }),
    ).rejects.toThrow(/delay/);

    await expect(
      startTactileStem({
        sinkId: "usb-1",
        screen: FULL_SCREEN,
        rhythm: { kind: "steady", rhythmHz: 40 },
        profileId: "shokz_openrun_pro_2",
        boneConduction: { boneTrimDb: 2 },
        env: { createContext: () => fake.context, createDoseLimiter: async () => makeDoseLimiter().limiter },
      }),
    ).rejects.toThrow(/trim/);

    // Start Dayton BST-1: builds passive 30 Hz peaking notch BEFORE single outputGain -> ceilingLimiter.
    const bstDose = makeDoseLimiter();
    const bstCtrl = await startTactileStem({
      sinkId: "usb-bst1",
      screen: FULL_SCREEN,
      rhythm: { kind: "steady", rhythmHz: 30 },
      level: 1.0,
      profileId: "dayton_bst_1",
      safetyScale: 0.8,
      doseTaperGain: 0.9,
      env: { createContext: () => fake.context, createDoseLimiter: async () => bstDose.limiter },
    });
    expect(fake.filters).toHaveLength(4);
    expect(fake.filters[3].type).toBe("peaking");
    expect(fake.filters[3].frequency.value).toBe(30);
    expect(fake.waveShapers).toHaveLength(1);

    const independentCeiling = Math.pow(10, -12 / 20);
    // The dose cap goes to the limiter; the output gain carries level, safety scale and ceiling.
    expect(bstCtrl.status().targetGainLinear).toBeCloseTo(0.8 * independentCeiling, 8);
    expect(bstCtrl.status().safetyScale).toBe(0.8);
    expect(bstCtrl.status().doseTaperGain).toBe(0.9);
    expect(bstDose.limiter.setCap).toHaveBeenLastCalledWith(0.9);

    // Monotonic downward safety scaling; 0 and NaN strictly silence (never add vibration).
    bstCtrl.setSafetyScale(0.4);
    expect(bstCtrl.status().targetGainLinear).toBeCloseTo(0.4 * independentCeiling, 8);
    bstCtrl.setDoseTaperGain(0.5);
    expect(bstDose.limiter.setCap).toHaveBeenLastCalledWith(0.5);
    expect(bstCtrl.status().doseTaperGain).toBe(0.5);
    expect(bstCtrl.status().targetGainLinear).toBeCloseTo(0.4 * independentCeiling, 8);
    bstCtrl.setSafetyScale(0);
    expect(bstCtrl.status().targetGainLinear).toBe(0);
    bstCtrl.setSafetyScale(Number.NaN);
    expect(bstCtrl.status().targetGainLinear).toBe(0);
    bstCtrl.setSafetyScale(1.0);
    bstCtrl.setProfile("woojer_vest_4");
    expect(bstCtrl.status().profileId).toBe("woojer_vest_4");
    bstCtrl.setProfile("dayton_tt25_8");
    expect(bstCtrl.status().profileId).toBe("dayton_tt25_8");
    await bstCtrl.stop();
    expect(bstCtrl.status().safetyScale).toBe(0);
    bstCtrl.setProfile("woojer_mat");

    const shokzSecCtrl = await startTactileStem({
      sinkId: "usb-shokz",
      screen: FULL_SCREEN,
      rhythm: { kind: "steady", rhythmHz: 40 },
      profileId: "shokz_openrun_pro_2",
      boneConduction: { boneDelayMs: 1.5, boneTrimDb: -3, invertBonePolarity: false },
      env: { createContext: () => fake.context, createDoseLimiter: async () => makeDoseLimiter().limiter },
    });
    expect(delays).toHaveLength(1);
    await shokzSecCtrl.stop();

    // Discrete multichannel Shokz OpenRun Pro 2 with bounded delay + passive trim + polarity inversion.
    const discreteFake = makeFakeSinkContext();
    (discreteFake.context as unknown as { destination: { maxChannelCount: number } }).destination = {
      maxChannelCount: 4,
    };
    const discreteDelays: { delayTime: FakeParam; connect: ReturnType<typeof vi.fn> }[] = [];
    (discreteFake.context as unknown as Record<string, unknown>).createDelay = vi.fn(() => {
      const d = { delayTime: makeParam(0, true), connect: vi.fn() };
      discreteDelays.push(d);
      return d;
    });
    const merger = { connect: vi.fn(), disconnect: vi.fn() } as unknown as ChannelMergerNode;
    const shokzDose = makeDoseLimiter({ weighting: "iso_5349_wh" });
    const shokzCtrl = attachDiscreteMultichannelTactileStem({
      doseLimiter: shokzDose.limiter,
      context: discreteFake.context,
      merger,
      route: {
        version: MULTICHANNEL_ROUTE_VERSION,
        totalChannels: 4,
        headphoneChannels: [0, 1],
        tactileChannels: [2, 3],
        pan: 0,
      },
      screen: FULL_SCREEN,
      rhythm: { kind: "steady", rhythmHz: 40 },
      level: 1.0,
      profileId: "shokz_openrun_pro_2",
      boneConduction: { boneDelayMs: 2.5, boneTrimDb: -6, invertBonePolarity: true },
    });
    expect(discreteDelays).toHaveLength(1);
    expect(discreteDelays[0].delayTime.value).toBeCloseTo(0.0025, 6);
    const outGain = discreteFake.gains.at(-1)!;
    const expectedMag = Math.pow(10, -6 / 20) * independentCeiling;
    expect(shokzCtrl.status().targetGainLinear).toBeCloseTo(expectedMag, 8);
    expect(outGain.gain.ramps.at(-1)!.value).toBeCloseTo(-expectedMag, 8);
    shokzCtrl.setSafetyScale(0.25);
    expect(shokzCtrl.status().targetGainLinear).toBeCloseTo(0.25 * expectedMag, 8);
    shokzCtrl.setDoseTaperGain(0.5);
    expect(shokzDose.limiter.setCap).toHaveBeenLastCalledWith(0.5);
    expect(shokzCtrl.status().targetGainLinear).toBeCloseTo(0.25 * expectedMag, 8);
    // A whole-body profile counts dose with another weighting, so it needs a restart.
    expect(() => shokzCtrl.setProfile("woojer_strap_4")).toThrow(/counts vibration dose differently/);
    expect(shokzCtrl.status().profileId).toBe("shokz_openrun_pro_2");
    await shokzCtrl.stop();
    shokzCtrl.setProfile("shokz_openrun_pro_2");
  });
});

const doseWorkletBytes = new Uint8Array(readFileSync(resolve(process.cwd(), "public/tactile-dose-worklet.js")));
const doseWasmBytes = new Uint8Array(readFileSync(resolve(process.cwd(), "public/fluctara_worklet_wasm_bg.wasm")));
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const doseWorkletUrl = `/_next/static/worklets/tactile-dose-worklet.${sha(doseWorkletBytes).slice(0, 16)}.js`;
const doseWasmUrl = `/_next/static/worklets/fluctara_worklet_wasm_bg.${sha(doseWasmBytes).slice(0, 16)}.wasm`;

/** Serve the build manifest and the shipped dose worklet and engine, as the integrity check reads them. */
function doseModuleFetcher() {
  const manifest = {
    schema: "fluctara.module-integrity.v2",
    build: "0123456789abcdef",
    modules: { [TACTILE_DOSE_WORKLET_PATH]: sha(doseWorkletBytes), [TACTILE_DOSE_WASM_PATH]: sha(doseWasmBytes) },
    immutable: { [TACTILE_DOSE_WORKLET_PATH]: doseWorkletUrl, [TACTILE_DOSE_WASM_PATH]: doseWasmUrl },
  };
  const served: Record<string, Uint8Array> = { [doseWorkletUrl]: doseWorkletBytes, [doseWasmUrl]: doseWasmBytes };
  return async (url: string) => {
    const bytes = url === "/runtime-module-integrity.json" ? new TextEncoder().encode(JSON.stringify(manifest)) : served[url];
    return {
      ok: bytes !== undefined,
      status: bytes === undefined ? 404 : 200,
      json: async () => manifest,
      text: async () => new TextDecoder().decode(bytes),
      arrayBuffer: async () => bytes!.slice().buffer,
    };
  };
}

/** An `AudioWorkletNode` stand-in that records how the limiter constructs it and what it posts. */
function makeWorkletNodeClass() {
  const created: { name: string; options: AudioWorkletNodeOptions; node: { port: { postMessage: ReturnType<typeof vi.fn>; onmessage: ((event: MessageEvent) => void) | null } } }[] = [];
  class FakeWorkletNode {
    readonly port = { postMessage: vi.fn(), onmessage: null as ((event: MessageEvent) => void) | null };
    constructor(_context: BaseAudioContext, name: string, options: AudioWorkletNodeOptions) {
      created.push({ name, options, node: this });
    }
  }
  return { NodeClass: FakeWorkletNode as unknown as typeof AudioWorkletNode, created };
}

describe("sample-accurate vibration-dose limiter on the active tactile output", () => {
  it("verifies, registers and configures the limiter, and maps its reports, caps and stop", async () => {
    const addModule = vi.fn(async () => undefined);
    const context = { audioWorklet: { addModule } } as unknown as BaseAudioContext;
    const { NodeClass, created } = makeWorkletNodeClass();
    const limiter = await createTactileDoseLimiter(context, getTactileTransducerProfile("woojer_vest_4"), {
      fetcher: doseModuleFetcher(),
      audioWorkletNode: NodeClass,
    });
    expect(addModule).toHaveBeenCalledWith(doseWorkletUrl);
    expect(created).toHaveLength(1);
    const [{ name, options, node }] = created;
    expect(name).toBe(TACTILE_DOSE_PROCESSOR_NAME);
    expect(options).toMatchObject({ numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1 });
    const processorOptions = options.processorOptions as Record<string, unknown>;
    expect(processorOptions.wasmModule).toBeInstanceOf(WebAssembly.Module);
    expect(processorOptions).toMatchObject({ weightingCode: 0, calibrationMS2PerFs: 0, proxyEavA8Fs: 0.05, proxyElvA8Fs: 0.115 });
    expect(limiter.weighting).toBe("iso_2631_wk");
    expect(limiter.calibrationMS2PerFs).toBeNull();
    expect(limiter.node).toBe(node);

    // A report before a listener is dropped; later reports reach the listener.
    node.port.onmessage!({ data: { type: "dose", status: "nominal", taper: 1, framesCounted: 128, weightedA8Fs: 0.001, estimatedA8MS2: null } } as MessageEvent);
    const reports: TactileDoseReport[] = [];
    limiter.onReport((report) => reports.push(report));
    node.port.onmessage!({ data: { type: "dose", status: "tapering", taper: 0.5, framesCounted: 4800, weightedA8Fs: 0.07, estimatedA8MS2: null } } as MessageEvent);
    node.port.onmessage!({ data: { type: "dose" } } as MessageEvent);
    node.port.onmessage!({ data: { type: "refused" } } as MessageEvent);
    expect(reports).toEqual([
      { status: "tapering", taper: 0.5, framesCounted: 4800, weightedA8Fs: 0.07, estimatedA8MS2: null, authority: ISO_2631_PROXY_AUTHORITY },
      { status: "limit_reached", taper: 0, framesCounted: 0, weightedA8Fs: 0, estimatedA8MS2: null, authority: ISO_2631_PROXY_AUTHORITY },
      { status: "limit_reached", taper: 0, framesCounted: 0, weightedA8Fs: 0, estimatedA8MS2: null, authority: ISO_2631_PROXY_AUTHORITY },
    ]);
    limiter.setCap(2);
    limiter.setCap(Number.NaN);
    limiter.stop();
    expect(node.port.postMessage.mock.calls).toEqual([[{ type: "cap", value: 1 }], [{ type: "cap", value: 0 }], [{ type: "stop" }]]);
  });

  it("counts a hand-arm profile with W_h and a calibrated transducer as measured acceleration", async () => {
    const context = { audioWorklet: { addModule: vi.fn(async () => undefined) } } as unknown as BaseAudioContext;
    const { NodeClass, created } = makeWorkletNodeClass();
    const shokz = await createTactileDoseLimiter(context, getTactileTransducerProfile("shokz_openrun_pro_2"), {
      fetcher: doseModuleFetcher(),
      audioWorkletNode: NodeClass,
    });
    const generic = getTactileTransducerProfile("generic_bounded_25_80hz");
    const measured = { ...generic, sensitivityMS2PerFs: { ...generic.sensitivityMS2PerFs, value: 3 } };
    const calibrated = await createTactileDoseLimiter(context, measured, { fetcher: doseModuleFetcher(), audioWorkletNode: NodeClass });
    const handArmMeasured = await createTactileDoseLimiter(
      context,
      { ...measured, defaultWeighting: "iso_5349_wh" },
      { fetcher: doseModuleFetcher(), audioWorkletNode: NodeClass },
    );
    expect((created[0].options.processorOptions as Record<string, unknown>).weightingCode).toBe(2);
    expect((created[1].options.processorOptions as Record<string, unknown>).calibrationMS2PerFs).toBe(3);
    expect(shokz.weighting).toBe("iso_5349_wh");
    expect(calibrated.calibrationMS2PerFs).toBe(3);
    const authorities: string[] = [];
    for (const [limiter, index] of [[shokz, 0], [calibrated, 1], [handArmMeasured, 2]] as const) {
      limiter.onReport((report) => authorities.push(report.authority));
      created[index].node.port.onmessage!({ data: { type: "dose", status: "nominal", taper: 1, framesCounted: 1, weightedA8Fs: 0, estimatedA8MS2: 0.01 } } as MessageEvent);
    }
    expect(authorities).toEqual([ISO_5349_PROXY_AUTHORITY, ISO_2631_CALIBRATED_AUTHORITY, ISO_5349_CALIBRATED_AUTHORITY]);
  });

  it("accepts proxy limits at or below the defaults and refuses looser or malformed ones", async () => {
    const profile = getTactileTransducerProfile("generic_bounded_25_80hz");
    const context = { audioWorklet: { addModule: vi.fn(async () => undefined) } } as unknown as BaseAudioContext;
    const { NodeClass, created } = makeWorkletNodeClass();
    await createTactileDoseLimiter(context, profile, { fetcher: doseModuleFetcher(), audioWorkletNode: NodeClass }, { proxyEavA8Fs: 0.001, proxyElvA8Fs: 0.002 });
    expect(created[0].options.processorOptions).toMatchObject({ proxyEavA8Fs: 0.001, proxyElvA8Fs: 0.002 });
    for (const limits of [
      { proxyEavA8Fs: 0, proxyElvA8Fs: 0.1 },
      { proxyEavA8Fs: 0.01, proxyElvA8Fs: 0.01 },
      { proxyEavA8Fs: 0.06, proxyElvA8Fs: 0.1 },
      { proxyEavA8Fs: 0.01, proxyElvA8Fs: 0.2 },
      { proxyEavA8Fs: Number.NaN, proxyElvA8Fs: 0.1 },
    ]) {
      await expect(createTactileDoseLimiter(context, profile, { audioWorkletNode: NodeClass }, limits)).rejects.toThrow(RangeError);
    }
    expect(created).toHaveLength(1);
  });

  it("refuses a browser without AudioWorklet and a module that fails its integrity check", async () => {
    const profile = getTactileTransducerProfile("generic_bounded_25_80hz");
    const { NodeClass } = makeWorkletNodeClass();
    await expect(createTactileDoseLimiter({} as BaseAudioContext, profile, { audioWorkletNode: NodeClass })).rejects.toThrow(/cannot run the tactile vibration-dose limiter/);
    const withWorklet = { audioWorklet: { addModule: vi.fn(async () => undefined) } } as unknown as BaseAudioContext;
    await expect(createTactileDoseLimiter(withWorklet, profile)).rejects.toThrow(/cannot run/);
    const tampered = async (url: string) => {
      const response = await doseModuleFetcher()(url);
      return url === doseWorkletUrl ? { ...response, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer } : response;
    };
    await expect(createTactileDoseLimiter(withWorklet, profile, { fetcher: tampered, audioWorkletNode: NodeClass })).rejects.toThrow(/integrity check/);
  });

  it("starts no tactile output when the limiter cannot start, and closes the context", async () => {
    const noWorklet = makeFakeSinkContext();
    await expect(
      startTactileStem({ sinkId: "usb-tactile-1", screen: FULL_SCREEN, rhythm: { kind: "steady", rhythmHz: 40 }, env: { createContext: () => noWorklet.context } }),
    ).rejects.toThrow(/vibration-dose limiter, which could not start: This browser cannot run/);
    expect(noWorklet.oscillators).toHaveLength(0);
    expect(noWorklet.context.close).toHaveBeenCalledOnce();
    const silent = makeFakeSinkContext();
    await expect(
      startTactileStem({
        sinkId: "usb-tactile-1",
        screen: FULL_SCREEN,
        rhythm: { kind: "steady", rhythmHz: 40 },
        env: { createContext: () => silent.context, createDoseLimiter: () => Promise.reject("no reason") },
      }),
    ).rejects.toThrow(/^Tactile output needs its vibration-dose limiter, which could not start\.$/);
    expect(silent.oscillators).toHaveLength(0);
  });

  it("follows the limiter's reports, sends caps and refuses a profile that counts dose differently", async () => {
    const fake = makeFakeSinkContext();
    const dose = makeDoseLimiter();
    const statuses: TactileStemStatus[] = [];
    const ctrl = await startTactileStem({
      sinkId: "usb-tactile-1",
      screen: FULL_SCREEN,
      rhythm: { kind: "steady", rhythmHz: 40 },
      onStatus: (status) => statuses.push(status),
      env: { createContext: () => fake.context, createDoseLimiter: async () => dose.limiter },
    });
    expect(dose.limiter.setCap).toHaveBeenCalledWith(1);
    expect(ctrl.status().dose).toBeNull();
    expect(ctrl.status().doseTaperGain).toBe(1);
    dose.report(0.6);
    expect(ctrl.status().dose?.status).toBe("tapering");
    expect(ctrl.status().doseTaperGain).toBe(0.6);
    expect(statuses.at(-1)?.doseTaperGain).toBe(0.6);
    ctrl.setDoseTaperGain(0.3);
    expect(dose.limiter.setCap).toHaveBeenLastCalledWith(0.3);
    expect(ctrl.status().doseTaperGain).toBe(0.3);
    dose.report(0);
    expect(ctrl.status().doseTaperGain).toBe(0);
    expect(ctrl.status().dose?.status).toBe("limit_reached");
    expect(() => ctrl.setProfile("shokz_openrun_pro_2")).toThrow(/counts vibration dose differently/);
    const calibrated = makeDoseLimiter({ calibrationMS2PerFs: 3 });
    const calibratedCtrl = await startTactileStem({
      sinkId: "usb-tactile-1",
      screen: FULL_SCREEN,
      rhythm: { kind: "steady", rhythmHz: 40 },
      env: { createContext: () => makeFakeSinkContext().context, createDoseLimiter: async () => calibrated.limiter },
    });
    expect(() => calibratedCtrl.setProfile("woojer_vest_4")).toThrow(/counts vibration dose differently/);
    await calibratedCtrl.stop();
    const gainEvents = fake.gains.at(-1)!.gain.ramps.length;
    dose.report(0);
    expect(fake.gains.at(-1)!.gain.ramps.length).toBe(gainEvents);
    await ctrl.stop();
    expect(ctrl.status().dose?.taper).toBe(0);
    expect(dose.limiter.stop).toHaveBeenCalledOnce();
    const stoppedStatus = ctrl.status();
    dose.report(0.4);
    expect(ctrl.status()).toBe(stoppedStatus);
  });

  it("follows the limiter's reports and switches between profiles that count dose alike on discrete channels", async () => {
    const fake = makeFakeSinkContext();
    (fake.context as unknown as { destination: { maxChannelCount: number } }).destination = { maxChannelCount: 4 };
    const dose = makeDoseLimiter();
    const ctrl = attachDiscreteMultichannelTactileStem({
      doseLimiter: dose.limiter,
      context: fake.context,
      merger: { connect: vi.fn(), disconnect: vi.fn() } as unknown as ChannelMergerNode,
      route: { version: MULTICHANNEL_ROUTE_VERSION, totalChannels: 4, headphoneChannels: [0, 1], tactileChannels: [2, 3], pan: 0 },
      screen: FULL_SCREEN,
      rhythm: { kind: "steady", rhythmHz: 40 },
      doseTaperGain: 0.8,
    });
    expect(dose.limiter.setCap).toHaveBeenCalledWith(0.8);
    dose.report(0.5);
    expect(ctrl.status().doseTaperGain).toBe(0.5);
    expect(ctrl.status().dose?.status).toBe("tapering");
    ctrl.setProfile("woojer_vest_4");
    expect(ctrl.status().profileId).toBe("woojer_vest_4");
    expect(ctrl.status().effectiveMaxHz).toBe(getTactileTransducerProfile("woojer_vest_4").effectiveMaxHz);
    await ctrl.stop();
    expect(ctrl.status().dose?.taper).toBe(0.5);
    const stoppedStatus = ctrl.status();
    dose.report(0.2);
    expect(ctrl.status()).toBe(stoppedStatus);
  });

  it("refuses to attach a discrete stem without its limiter or with one counting another way", () => {
    const fake = makeFakeSinkContext();
    (fake.context as unknown as { destination: { maxChannelCount: number } }).destination = { maxChannelCount: 4 };
    const base = {
      context: fake.context,
      merger: { connect: vi.fn(), disconnect: vi.fn() } as unknown as ChannelMergerNode,
      route: { version: MULTICHANNEL_ROUTE_VERSION, totalChannels: 4, headphoneChannels: [0, 1] as const, tactileChannels: [2, 3] as const, pan: 0 },
      screen: FULL_SCREEN,
      rhythm: { kind: "steady" as const, rhythmHz: 40 },
    };
    expect(() => attachDiscreteMultichannelTactileStem({ ...base } as unknown as Parameters<typeof attachDiscreteMultichannelTactileStem>[0])).toThrow(/create it before attaching/);
    expect(() => attachDiscreteMultichannelTactileStem({ ...base, doseLimiter: makeDoseLimiter({ weighting: "iso_5349_wh" }).limiter })).toThrow(/counts vibration dose differently/);
    expect(fake.oscillators).toHaveLength(0);
  });
});
