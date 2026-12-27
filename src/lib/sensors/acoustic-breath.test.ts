// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Local acoustic breath-phase driver, canonical frame, abort lifetime & SensorBus tests
import { describe, expect, it, vi } from "vitest";
import { ModuleIntegrityError } from "@/lib/module-integrity";
import {
  ACOUSTIC_BREATH_MAX_CYCLE_SCALE,
  ACOUSTIC_BREATH_MIN_CYCLE_SCALE,
  ACOUSTIC_BREATH_UNCERTAINTY_NS,
  ACOUSTIC_BREATH_WORKLET_URL,
  buildAcousticBreathSignalFrame,
  clampAcousticBreathTrustClass,
  classifyBreathPhaseLabel,
  computeMacroBreathPacing,
  createLocalAcousticBreathBus,
  isAcousticBreathSupported,
  parseBreathWorkletMessage,
  startAcousticBreathSession,
  wrapBreathPhase,
  type AcousticAudioContextLike,
  type AcousticBreathSignalFrameV1,
  type AcousticBreathTelemetry,
  type BreathWorkletNodeLike,
} from "./acoustic-breath";
import { HANGING_STEP_MS } from "../../../config/test/limits";

function makeDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("acoustic breath trust-tier ceiling, canonical SignalFrame & SensorBus", () => {
  it("never escalates acoustic breath to tier1_sub_cycle_phase_lock", () => {
    expect(clampAcousticBreathTrustClass("tier1_sub_cycle_phase_lock", true)).toBe("tier2_macro_control");
    expect(clampAcousticBreathTrustClass("tier1_sub_cycle_phase_lock", false)).toBe("tier3_observational");
    expect(clampAcousticBreathTrustClass("anything", true)).toBe("tier2_macro_control");
  });

  it("wraps phase cleanly and classifies all four respiratory cycle quadrants", () => {
    expect(wrapBreathPhase(Number.NaN)).toBe(0);
    expect(wrapBreathPhase(-Math.PI / 2)).toBeCloseTo(1.5 * Math.PI, 8);
    expect(classifyBreathPhaseLabel(0.5)).toBe("inhale");
    expect(classifyBreathPhaseLabel(Math.PI * 0.5)).toBe("peak");
    expect(classifyBreathPhaseLabel(Math.PI)).toBe("exhale");
    expect(classifyBreathPhaseLabel(Math.PI * 1.7)).toBe("trough");
  });

  it("validates untrusted worklet messages fail-closed and rejects malformed or out-of-range fields", () => {
    expect(parseBreathWorkletMessage(null)).toBeNull();
    expect(parseBreathWorkletMessage({ type: "stopped", frame: 100 })).toBeNull();
    expect(
      parseBreathWorkletMessage({
        type: "breath_frame",
        frame: Number.NaN,
        timestampSec: 1,
        envelopeRms: 0.1,
        breathRateBpm: 6,
        phaseRad: 1,
        snrDb: 12,
        quality: 0.9,
        valid: true,
        reason: "locked",
      }),
    ).toBeNull();

    const locked = parseBreathWorkletMessage({
      type: "breath_frame",
      frame: 48000,
      timestampSec: 1.0,
      envelopeRms: 0.08,
      breathRateBpm: 6.0,
      phaseRad: 7.283185307179586,
      snrDb: 14.2,
      quality: 0.92,
      valid: true,
      reason: "locked",
      trustClass: "tier1_sub_cycle_phase_lock",
    });
    expect(locked).not.toBeNull();
    expect(locked!.trustClass).toBe("tier2_macro_control");
    expect(locked!.phaseRad).toBeCloseTo(1.0, 6);
    expect(locked!.valid).toBe(true);

    const bogusRate = parseBreathWorkletMessage({
      type: "breath_frame",
      frame: 1000,
      timestampSec: 0.5,
      envelopeRms: 0.05,
      breathRateBpm: 90,
      phaseRad: 1,
      snrDb: 10,
      quality: 0.9,
      valid: true,
      reason: "locked",
    });
    expect(bogusRate?.valid).toBe(false);
    expect(bogusRate?.trustClass).toBe("tier3_observational");
    expect(bogusRate?.reason).toBe("low_periodicity_snr");

    const unknownReason = parseBreathWorkletMessage({
      type: "breath_frame",
      frame: 1000,
      timestampSec: 0.5,
      envelopeRms: 0.01,
      breathRateBpm: 0,
      phaseRad: 0,
      snrDb: -10,
      quality: 0,
      valid: false,
      reason: "unrecognised_code",
    });
    expect(unknownReason?.reason).toBe("warming_up");
  });

  it("emits canonical fluctara.frame.v1 SignalFrame matching JSON Schema & Python SignalFrame", () => {
    const validTel: AcousticBreathTelemetry = {
      frame: 96000,
      timestampSec: 2.0,
      envelopeRms: 0.07,
      breathRateBpm: 6.0,
      phaseRad: 1.25,
      snrDb: 11.4,
      quality: 0.89,
      valid: true,
      reason: "locked",
      trustClass: "tier2_macro_control",
    };
    const f1 = buildAcousticBreathSignalFrame(validTel, {
      sequence: 1,
      epochId: "ep-1",
      authorizationRefs: [
        {
          authority_id: "consent-01",
          purpose_id: "macro_breath_pacing",
          basis: "explicit_consent",
          policy_version: "2026-11",
        },
      ],
    });
    expect(f1.schema).toBe("fluctara.frame.v1");
    expect(f1.source).toEqual({
      source_id: "browser-microphone-acoustic-breath",
      source_kind: "browser_acoustic_microphone",
      manufacturer: "Browser",
      model: "Acoustic Breath Worklet",
      firmware: null,
      hardware_id_hash: null,
      simulated: false,
    });
    expect(f1.time).toEqual({
      schema: "fluctara.scientific-time.v1",
      role: "host_receive",
      origin: "host_observed",
      domain_id: "browser-audiocontext",
      epoch_id: "ep-1",
      ticks: 2_000_000_000,
      sequence: 1,
      uncertainty_ns: ACOUSTIC_BREATH_UNCERTAINTY_NS,
    });
    expect("tick_rate_hz" in f1.time).toBe(false);
    expect(f1.quality).toEqual([
      {
        code: "acoustic_breath_tier2_macro",
        severity: "information",
        channel_index: null,
        detail: "snr_db=11.4",
      },
    ]);
    expect(f1.channels).toHaveLength(2);
    expect(f1.channels[0].axes).toEqual([]);
    expect(f1.channels[0].body_site).toEqual({
      site_id: "airway.ambient_airflow",
      laterality: null,
      placement: "browser_microphone",
    });
    expect("reference" in f1.channels[0]).toBe(false);
    expect(f1.authorization_refs).toEqual([
      {
        authority_id: "consent-01",
        purpose_id: "macro_breath_pacing",
        basis: "explicit_consent",
        policy_version: "2026-11",
      },
    ]);
    expect(f1.missing).toEqual([]);

    const clipped: AcousticBreathTelemetry = {
      ...validTel,
      breathRateBpm: 0,
      phaseRad: 0,
      valid: false,
      reason: "input_clipped",
      trustClass: "tier3_observational",
    };
    const f2 = buildAcousticBreathSignalFrame(clipped, { sequence: 2, epochId: "ep-1" });
    expect(f2.quality[0]).toEqual({
      code: "acoustic_breath_input_clipped",
      severity: "invalid",
      channel_index: null,
      detail: "trust=tier3_observational",
    });
    expect(f2.missing).toEqual([{ offset: 0, length: 1, reason: "input_clipped" }]);
  });

  it("publishes to LocalAcousticBreathBus and bounds macro pacing strictly to Tier-2 +/-15%", () => {
    const bus = createLocalAcousticBreathBus();
    const seen: Array<AcousticBreathSignalFrameV1 | null> = [];
    const unsub = bus.subscribe((ev) => seen.push(ev ? ev.frame : null));

    const telFast: AcousticBreathTelemetry = {
      frame: 48000,
      timestampSec: 1.0,
      envelopeRms: 0.08,
      breathRateBpm: 12.0,
      phaseRad: 0.5,
      snrDb: 12.0,
      quality: 0.9,
      valid: true,
      reason: "locked",
      trustClass: "tier2_macro_control",
    };
    const frameFast = buildAcousticBreathSignalFrame(telFast, { sequence: 1, epochId: "ep-b" });
    bus.publish({ telemetry: telFast, frame: frameFast });
    expect(bus.publishedCount()).toBe(1);
    expect(bus.latest()?.frame.frame_id).toBe("browser:acoustic-breath:1");

    const projFast = computeMacroBreathPacing({ telemetry: telFast, frame: frameFast }, 6.0);
    expect(projFast.trustClass).toBe("tier2_macro_control");
    expect(projFast.locked).toBe(true);
    expect(projFast.suggestedCycleScale).toBe(ACOUSTIC_BREATH_MIN_CYCLE_SCALE);

    const telSlow: AcousticBreathTelemetry = { ...telFast, breathRateBpm: 4.0 };
    const projSlow = computeMacroBreathPacing({ telemetry: telSlow, frame: frameFast }, 6.0);
    expect(projSlow.suggestedCycleScale).toBe(ACOUSTIC_BREATH_MAX_CYCLE_SCALE);

    const telTier3: AcousticBreathTelemetry = {
      ...telFast,
      valid: false,
      reason: "low_periodicity_snr",
      trustClass: "tier3_observational",
    };
    const projTier3 = computeMacroBreathPacing({ telemetry: telTier3, frame: frameFast }, 6.0);
    expect(projTier3.trustClass).toBe("tier3_observational");
    expect(projTier3.locked).toBe(false);
    expect(projTier3.suggestedCycleScale).toBe(1.0);

    bus.clear();
    expect(bus.latest()).toBeNull();
    expect(bus.publishedCount()).toBe(0);
    expect(seen).toEqual([frameFast, null]);
    unsub();
  });
});

describe("startAcousticBreathSession unified lifetime, integrity & failure paths", () => {
  it("reports unsupported cleanly when navigator.mediaDevices or AudioWorklet is unavailable", async () => {
    expect(isAcousticBreathSupported({ navigator: {}, hasAudioWorklet: false })).toBe(false);
    const res = await startAcousticBreathSession({
      navigator: {},
      hasAudioWorklet: false,
      onTelemetry: vi.fn(),
    });
    expect(res.status).toBe("unsupported");
  });

  it("returns permission_denied when getUserMedia rejects", async () => {
    const res = await startAcousticBreathSession({
      navigator: {
        mediaDevices: {
          getUserMedia: vi.fn().mockRejectedValue(new Error("User dismissed mic prompt")),
        },
      },
      createAudioContext: vi.fn(),
      createWorkletNode: vi.fn(),
      onTelemetry: vi.fn(),
    });
    expect(res.status).toBe("permission_denied");
    if (res.status === "permission_denied") {
      expect(res.message).toMatch(/User dismissed mic prompt/);
    }
  });

  it("stops microphone tracks when AudioContext construction throws after getUserMedia", async () => {
    const trackStop = vi.fn();
    const res = await startAcousticBreathSession({
      navigator: {
        mediaDevices: {
          getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: trackStop }] }),
        },
      },
      createAudioContext: () => {
        throw new Error("AudioContext blocked");
      },
      createWorkletNode: vi.fn(),
      onTelemetry: vi.fn(),
    });
    expect(res.status).toBe("unsupported");
    expect(trackStop).toHaveBeenCalledTimes(1);
  });

  it("refuses tampered worklet module before calling addModule and cleans up mic + AudioContext", async () => {
    const trackStop = vi.fn();
    const close = vi.fn().mockResolvedValue(undefined);
    const addModule = vi.fn().mockResolvedValue(undefined);
    const res = await startAcousticBreathSession({
      navigator: {
        mediaDevices: {
          getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: trackStop }] }),
        },
      },
      createAudioContext: () => ({
        sampleRate: 48000,
        destination: { connect: vi.fn(), disconnect: vi.fn() },
        audioWorklet: { addModule },
        createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
        createGain: () => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }),
        close,
      }),
      createWorkletNode: vi.fn(),
      verifyWorkletModule: vi
        .fn()
        .mockRejectedValue(new ModuleIntegrityError(ACOUSTIC_BREATH_WORKLET_URL, "mismatch")),
      onTelemetry: vi.fn(),
    });
    expect(res.status).toBe("unsupported");
    if (res.status === "unsupported") {
      expect(res.message).toMatch(/integrity check/i);
    }
    expect(addModule).not.toHaveBeenCalled();
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("aborts cleanly while addModule is pending, stopping tracks and closing AudioContext without connecting", async () => {
    const trackStop = vi.fn();
    const close = vi.fn().mockResolvedValue(undefined);
    const addModuleDeferred = makeDeferred<void>();
    const createWorkletNode = vi.fn();
    const controller = new AbortController();

    const startPromise = startAcousticBreathSession({
      signal: controller.signal,
      navigator: {
        mediaDevices: {
          getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: trackStop }] }),
        },
      },
      createAudioContext: () => ({
        sampleRate: 48000,
        destination: { connect: vi.fn(), disconnect: vi.fn() },
        audioWorklet: { addModule: () => addModuleDeferred.promise },
        createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
        createGain: () => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }),
        close,
      }),
      createWorkletNode,
      verifyWorkletModule: vi
        .fn()
        .mockResolvedValue("/_next/static/worklets/breath-mic-worklet.0123456789abcdef.js"),
      onTelemetry: vi.fn(),
    });

    await vi.waitFor(() => {
      expect(trackStop).toHaveBeenCalledTimes(0);
    }, { timeout: HANGING_STEP_MS });
    controller.abort();
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);

    addModuleDeferred.resolve(undefined);
    const result = await startPromise;
    expect(result.status).toBe("aborted");
    expect(createWorkletNode).not.toHaveBeenCalled();
  });

  it("verifies immutable worklet URL, connects silent audio graph, streams canonical frames, and tears down cleanly", async () => {
    const trackStop = vi.fn();
    const close = vi.fn().mockResolvedValue(undefined);
    const resume = vi.fn().mockResolvedValue(undefined);
    const addModule = vi.fn().mockResolvedValue(undefined);
    const gainNode = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
    const sourceNode = { connect: vi.fn(), disconnect: vi.fn() };
    const workletNode: BreathWorkletNodeLike = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      port: { onmessage: null, postMessage: vi.fn() },
    };
    const fakeCtx: AcousticAudioContextLike = {
      sampleRate: 48000,
      state: "suspended",
      destination: { connect: vi.fn(), disconnect: vi.fn() },
      audioWorklet: { addModule },
      resume,
      createMediaStreamSource: vi.fn().mockReturnValue(sourceNode),
      createGain: vi.fn().mockReturnValue(gainNode),
      close,
    };
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop: trackStop }] });
    const received: Array<{ telemetry: AcousticBreathTelemetry; frame: AcousticBreathSignalFrameV1 }> = [];
    const immutableUrl = "/_next/static/worklets/breath-mic-worklet.fedcba9876543210.js";

    const result = await startAcousticBreathSession({
      navigator: { mediaDevices: { getUserMedia } },
      createAudioContext: () => fakeCtx,
      createWorkletNode: () => workletNode,
      verifyWorkletModule: vi.fn().mockResolvedValue(immutableUrl),
      onTelemetry: (telemetry, frame) => received.push({ telemetry, frame }),
    });

    expect(result.status).toBe("connected");
    if (result.status !== "connected") return;

    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    });
    expect(resume).toHaveBeenCalledTimes(1);
    expect(addModule).toHaveBeenCalledWith(immutableUrl);
    expect(gainNode.gain.value).toBe(0);

    workletNode.port.onmessage!({
      data: {
        type: "breath_frame",
        frame: 48000,
        timestampSec: 1.0,
        envelopeRms: 0.06,
        breathRateBpm: 6.0,
        phaseRad: 1.0,
        snrDb: 12.0,
        quality: 0.91,
        valid: true,
        reason: "locked",
        trustClass: "tier2_macro_control",
      },
    });
    expect(received).toHaveLength(1);
    expect(received[0].frame.time.role).toBe("host_receive");
    expect(received[0].frame.time.origin).toBe("host_observed");

    result.session.reset();
    expect(workletNode.port.postMessage).toHaveBeenCalledWith({ type: "reset" });

    await result.session.stop();
    await result.session.stop();
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("stops a late-resolving getUserMedia stream when cancelled before permission resolves", async () => {
    const trackStop = vi.fn();
    const gumDeferred = makeDeferred<{ getTracks: () => Array<{ stop: () => void }> }>();
    const createAudioContext = vi.fn();
    const controller = new AbortController();

    const startPromise = startAcousticBreathSession({
      signal: controller.signal,
      navigator: {
        mediaDevices: {
          getUserMedia: () => gumDeferred.promise,
        },
      },
      createAudioContext,
      createWorkletNode: vi.fn(),
      verifyWorkletModule: vi.fn(),
      onTelemetry: vi.fn(),
    });

    // Cancel BEFORE getUserMedia resolves (simulating clicking Cancel Startup during prompt).
    controller.abort();
    expect(trackStop).not.toHaveBeenCalled();

    // Now the browser resolves getUserMedia with a live track; it must be stopped immediately.
    gumDeferred.resolve({ getTracks: () => [{ stop: trackStop }] });
    const res = await startPromise;
    expect(res.status).toBe("aborted");
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(createAudioContext).not.toHaveBeenCalled();
  });
});
