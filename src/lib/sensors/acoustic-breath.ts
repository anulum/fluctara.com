// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Zero-hardware local acoustic breath-phase microphone driver & local SensorBus

import {
  ModuleIntegrityError,
  verifyRuntimeModule,
  type IntegrityFetcher,
} from "@/lib/module-integrity";
import {
  ACOUSTIC_BREATH_MIN_SNR_DB,
  buildAcousticBreathSignalFrame,
  parseBreathWorkletMessage,
  type AcousticBreathAuthorizationRef,
  type AcousticBreathSignalFrameV1,
  type AcousticBreathTelemetry,
} from "./acoustic-breath-frame";

export * from "./acoustic-breath-bus";
export * from "./acoustic-breath-frame";
export * from "./acoustic-breath-pacing";

/** Public logical URL of the local acoustic breath AudioWorklet module. */
export const ACOUSTIC_BREATH_WORKLET_URL = "/breath-mic-worklet.js";

/** Registered AudioWorkletProcessor name for local acoustic breath analysis. */
export const ACOUSTIC_BREATH_PROCESSOR_NAME = "fluctara-breath-mic";

/** Minimal MediaStreamTrack surface required for microphone teardown. */
export interface MicTrackLike {
  /** Optional readyState reported by the browser track. */
  readyState?: string;
  /** Release the physical microphone track. */
  stop(): void;
}

/** Minimal MediaStream surface returned by getUserMedia. */
export interface MicStreamLike {
  /** Return active audio tracks for cleanup. */
  getTracks(): MicTrackLike[];
}

/** Minimal Navigator surface required for local microphone capture. */
export interface AcousticNavigatorLike {
  /** Browser mediaDevices API (audio-only capture; camera is never requested). */
  mediaDevices?: {
    /** Request a microphone audio stream with the supplied constraints. */
    getUserMedia?: (constraints: {
      audio: {
        echoCancellation: boolean;
        noiseSuppression: boolean;
        autoGainControl: boolean;
      };
      video: false;
    }) => Promise<MicStreamLike>;
  };
}

/** Minimal AudioNode connection surface for deterministic worklet testing. */
export interface AudioNodeLike {
  /** Connect to a downstream node. */
  connect(destination: AudioNodeLike): unknown;
  /** Disconnect all outgoing connections. */
  disconnect(): void;
}

/** Minimal AudioWorkletNode surface for local breath telemetry. */
export interface BreathWorkletNodeLike extends AudioNodeLike {
  /** MessagePort exchanging scalar telemetry with the AudioWorklet thread. */
  port: {
    /** Handler for scalar breath telemetry from the processor. */
    onmessage: ((event: { data: unknown }) => void) | null;
    /** Send a lifecycle command to the processor. */
    postMessage(message: unknown): void;
  };
}

/** Minimal GainNode surface keeping mic monitoring strictly muted. */
export interface SilentGainNodeLike extends AudioNodeLike {
  /** Gain parameter fixed at 0 to avoid speaker feedback. */
  gain: {
    /** Gain applied to the worklet output, set to zero for capture. */
    value: number;
  };
}

/** Minimal AudioContext surface used by the acoustic breath session. */
export interface AcousticAudioContextLike {
  /** Context audio sample rate in hertz. */
  sampleRate: number;
  /** Context running state. */
  state?: string;
  /** Destination node driving AudioWorklet rendering. */
  destination: AudioNodeLike;
  /** AudioWorklet module loader. */
  audioWorklet: {
    /** Load the local breath worklet module. */
    addModule(url: string): Promise<void>;
  };
  /** Resume a suspended AudioContext after a user gesture. */
  resume?: () => Promise<void>;
  /** Create a source node from the microphone stream. */
  createMediaStreamSource(stream: MicStreamLike): AudioNodeLike;
  /** Create a zero-gain node to mute speaker loopback. */
  createGain(): SilentGainNodeLike;
  /** Close the AudioContext on session stop. */
  close(): Promise<void>;
}

/** Factory hooks enabling deterministic dependency injection alongside real browser APIs. */
export interface AcousticBreathRuntimeHooks {
  /** Optional custom navigator (defaults to global navigator). */
  navigator?: AcousticNavigatorLike;
  /** Optional factory creating the AudioContext. */
  createAudioContext?: () => AcousticAudioContextLike;
  /** Optional factory creating the AudioWorkletNode. */
  createWorkletNode?: (
    context: AcousticAudioContextLike,
    name: string,
    options: { processorOptions: { minSnrDb: number } },
  ) => BreathWorkletNodeLike;
  /** Optional worklet integrity verifier (defaults to verifyRuntimeModule). */
  verifyWorkletModule?: (modulePath: string, fetcher?: IntegrityFetcher) => Promise<string>;
  /** Optional fetch adapter passed into verifyRuntimeModule. */
  integrityFetcher?: IntegrityFetcher;
  /** Whether AudioWorkletNode exists in the current runtime. */
  hasAudioWorklet?: boolean;
}

/** Options to start an opt-in local acoustic breath-phase session. */
export interface StartAcousticBreathOptions extends AcousticBreathRuntimeHooks {
  /** Callback receiving each validated acoustic breath telemetry tick and canonical frame. */
  onTelemetry: (telemetry: AcousticBreathTelemetry, frame: AcousticBreathSignalFrameV1) => void;
  /** Minimum periodicity SNR (dB) required for a valid lock (default 6 dB). */
  minSnrDb?: number;
  /** Optional logical worklet URL override (defaults to /breath-mic-worklet.js). */
  workletUrl?: string;
  /** Optional structured authorization references attached to emitted SignalFrames. */
  authorizationRefs?: AcousticBreathAuthorizationRef[];
  /** Optional AbortSignal governing the entire startup and capture lifetime. */
  signal?: AbortSignal;
}

/** Live handle for an active local acoustic breath capture session. */
export interface AcousticBreathSession {
  /** Current audio sample rate in hertz. */
  readonly sampleRate: number;
  /** Reset the worklet ring buffer without releasing the microphone. */
  reset(): void;
  /** Stop the worklet, release all microphone tracks, and close the AudioContext. */
  stop(): Promise<void>;
}

/** Explicit discriminated union for acoustic breath session start results. */
export type AcousticBreathConnectResult =
  | {
      /** Outcome of requesting a local breath session. */
      status: "connected";
      /** Connected local breath capture session. */
      session: AcousticBreathSession;
    }
  | {
      /** Outcome of requesting a local breath session. */
      status: "aborted";
      /** Explanation of the unavailable capture session. */
      message: string;
    }
  | {
      /** Outcome of requesting a local breath session. */
      status: "unsupported";
      /** Explanation of the unavailable capture session. */
      message: string;
    }
  | {
      /** Outcome of requesting a local breath session. */
      status: "permission_denied";
      /** Explanation of the unavailable capture session. */
      message: string;
    };

/**
 * Determine whether the current browser supports local microphone capture and AudioWorklet.
 *
 * @param hooks Optional runtime hooks for deterministic testing.
 * @returns True when getUserMedia, AudioContext, and AudioWorkletNode are available.
 */
export function isAcousticBreathSupported(hooks: AcousticBreathRuntimeHooks = {}): boolean {
  const nav: AcousticNavigatorLike | undefined =
    hooks.navigator ??
    (typeof navigator !== "undefined" ? (navigator as unknown as AcousticNavigatorLike) : undefined);
  const hasMic = typeof nav?.mediaDevices?.getUserMedia === "function";
  const hasCtx =
    typeof hooks.createAudioContext === "function" ||
    typeof globalThis.AudioContext === "function";
  const hasWorklet =
    hooks.hasAudioWorklet !== undefined
      ? hooks.hasAudioWorklet
      : typeof hooks.createWorkletNode === "function" ||
        typeof globalThis.AudioWorkletNode === "function";
  return hasMic && hasCtx && hasWorklet;
}

/**
 * Start a 100%-local in-browser acoustic breath-phase capture session.
 *
 * Enforces one unified AbortSignal-backed lifetime across microphone acquisition,
 * AudioContext creation/resume, SHA-256 worklet module integrity verification, and
 * AudioWorkletNode registration so navigation, cancellation, or mid-startup failures
 * never leave live microphone tracks or running AudioContexts behind.
 *
 * @param options Telemetry callbacks, SNR floor, optional AbortSignal, and runtime hooks.
 * @returns Connected session handle or explicit aborted / unsupported / permission_denied result.
 */
export async function startAcousticBreathSession(
  options: StartAcousticBreathOptions,
): Promise<AcousticBreathConnectResult> {
  if (options.signal?.aborted) {
    return { status: "aborted", message: "Acoustic breath startup was cancelled." };
  }
  if (!isAcousticBreathSupported(options)) {
    return {
      status: "unsupported",
      message:
        "Local acoustic breath detection requires a browser supporting microphone capture and AudioWorklet.",
    };
  }
  const nav = options.navigator ?? (navigator as unknown as AcousticNavigatorLike);
  const minSnrDb = options.minSnrDb ?? ACOUSTIC_BREATH_MIN_SNR_DB;
  const signal = options.signal;

  let stream: MicStreamLike | null = null;
  let stoppedStream: MicStreamLike | null = null;
  let context: AcousticAudioContextLike | null = null;
  let closedContext: AcousticAudioContextLike | null = null;
  let source: AudioNodeLike | null = null;
  let worklet: BreathWorkletNodeLike | null = null;
  let silentGain: SilentGainNodeLike | null = null;
  let released = false;
  let closePromise: Promise<void> | null = null;

  const stopTracks = (): void => {
    if (!stream || stoppedStream === stream) return;
    stoppedStream = stream;
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Best-effort track release during abort/error teardown.
      }
    }
  };

  const releaseAll = (): Promise<void> => {
    released = true;
    if (worklet) {
      const activeWorklet = worklet;
      worklet = null;
      activeWorklet.port.onmessage = null;
      try {
        activeWorklet.port.postMessage({ type: "stop" });
      } catch {
        // Ignore postMessage errors if port already closed.
      }
      try {
        activeWorklet.disconnect();
      } catch {
        // Ignore disconnect errors on partially wired nodes.
      }
    }
    if (source) {
      const activeSource = source;
      source = null;
      try {
        activeSource.disconnect();
      } catch {
        // Ignore disconnect errors on partially wired nodes.
      }
    }
    if (silentGain) {
      const activeGain = silentGain;
      silentGain = null;
      try {
        activeGain.disconnect();
      } catch {
        // Ignore disconnect errors on partially wired nodes.
      }
    }
    stopTracks();
    if (context && closedContext !== context) {
      closedContext = context;
      closePromise = Promise.resolve(context.close()).catch(() => undefined);
    }
    return closePromise ?? Promise.resolve();
  };

  const onAbort = (): void => {
    void releaseAll();
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  const detachAbort = (): void => {
    signal?.removeEventListener("abort", onAbort);
  };

  try {
    stream = await nav.mediaDevices!.getUserMedia!({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });
  } catch (err) {
    detachAbort();
    await releaseAll();
    if (signal?.aborted) {
      return { status: "aborted", message: "Acoustic breath startup was cancelled." };
    }
    const detail =
      err instanceof Error && err.message ? err.message : "Microphone access was denied.";
    return {
      status: "permission_denied",
      message: `Microphone permission denied (${detail}). Check browser microphone permissions and try again.`,
    };
  }

  if (signal?.aborted) {
    detachAbort();
    await releaseAll();
    return { status: "aborted", message: "Acoustic breath startup was cancelled." };
  }

  try {
    context = options.createAudioContext
      ? options.createAudioContext()
      : (new AudioContext() as unknown as AcousticAudioContextLike);

    if (signal?.aborted) {
      detachAbort();
      await releaseAll();
      return { status: "aborted", message: "Acoustic breath startup was cancelled." };
    }

    if (context.state === "suspended" && typeof context.resume === "function") {
      await context.resume();
    }
    if (signal?.aborted) {
      detachAbort();
      await releaseAll();
      return { status: "aborted", message: "Acoustic breath startup was cancelled." };
    }

    const logicalWorkletUrl = options.workletUrl ?? ACOUSTIC_BREATH_WORKLET_URL;
    const abortAwareFetcher: IntegrityFetcher =
      options.integrityFetcher ?? ((url: string) => fetch(url, { signal }));
    const verifyModule = options.verifyWorkletModule ?? verifyRuntimeModule;
    const verifiedWorkletUrl = await verifyModule(logicalWorkletUrl, abortAwareFetcher);

    if (signal?.aborted) {
      detachAbort();
      await releaseAll();
      return { status: "aborted", message: "Acoustic breath startup was cancelled." };
    }

    await context.audioWorklet.addModule(verifiedWorkletUrl);

    if (signal?.aborted) {
      detachAbort();
      await releaseAll();
      return { status: "aborted", message: "Acoustic breath startup was cancelled." };
    }

    worklet = options.createWorkletNode
      ? options.createWorkletNode(context, ACOUSTIC_BREATH_PROCESSOR_NAME, {
          processorOptions: { minSnrDb },
        })
      : (new AudioWorkletNode(
          context as unknown as AudioContext,
          ACOUSTIC_BREATH_PROCESSOR_NAME,
          { processorOptions: { minSnrDb } },
        ) as unknown as BreathWorkletNodeLike);
    source = context.createMediaStreamSource(stream);
    silentGain = context.createGain();
    silentGain.gain.value = 0;

    if (signal?.aborted) {
      detachAbort();
      await releaseAll();
      return { status: "aborted", message: "Acoustic breath startup was cancelled." };
    }

    source.connect(worklet);
    worklet.connect(silentGain);
    silentGain.connect(context.destination);

    const epochId = `acoustic-${Date.now()}`;
    let sequence = 0;

    worklet.port.onmessage = (event) => {
      if (released || signal?.aborted) return;
      const telemetry = parseBreathWorkletMessage(event.data);
      if (!telemetry) return;
      sequence += 1;
      const frame = buildAcousticBreathSignalFrame(telemetry, {
        sequence,
        epochId,
        authorizationRefs: options.authorizationRefs,
      });
      options.onTelemetry(telemetry, frame);
    };

    const activeWorklet = worklet;
    const sampleRate = context.sampleRate;
    const session: AcousticBreathSession = {
      sampleRate,
      reset() {
        if (!released) {
          activeWorklet.port.postMessage({ type: "reset" });
        }
      },
      async stop() {
        detachAbort();
        await releaseAll();
      },
    };
    return { status: "connected", session };
  } catch (err) {
    detachAbort();
    await releaseAll();
    if (signal?.aborted) {
      return { status: "aborted", message: "Acoustic breath startup was cancelled." };
    }
    if (err instanceof ModuleIntegrityError) {
      return { status: "unsupported", message: err.message };
    }
    const detail =
      err instanceof Error && err.message ? err.message : "AudioWorklet initialisation failed.";
    return {
      status: "unsupported",
      message: `Unable to start local acoustic breath processor (${detail}).`,
    };
  }
}
