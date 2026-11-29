// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Guided 3-second Golay/MLS acoustic round-trip loopback qualification

import { pauseEveryAudioSession } from "./audio-session-bus";
import { SILENCE_SETTLE_MS } from "./calibration-audio";
import type { AudioLoopbackComponent, AudioLoopbackProbeKind } from "./calibration-passport-contracts";
import { analyzeLoopbackCaptureWithWasm, buildLoopbackProbeStimulus, type BuildLoopbackProbeOptions, type LoopbackProbeStimulus } from "./loopback-wasm";
import { bindContextOutputSink, listAudioOutputSinks, verifyBoundSinkUnchanged } from "./loopback-sinks";
import { verifyRuntimeModule } from "./module-integrity";

export * from "./loopback-route";
export * from "./loopback-sinks";
export * from "./loopback-wasm";

/** Default scheduling lead (seconds) so capture is active before playback starts. */
export const LOOPBACK_DEFAULT_SCHEDULE_LEAD_SECONDS = 0.12;

/** Same-origin module path hosting the real-time loopback capture AudioWorkletProcessor. */
export const LOOPBACK_CAPTURE_WORKLET_MODULE_PATH = "/loopback-worklet.js" as const;

/** Registered AudioWorkletProcessor name for zero-drop dual-channel loopback capture. */
export const LOOPBACK_CAPTURE_WORKLET_PROCESSOR_NAME = "fluctara-loopback-capture-v1" as const;

/** Minimal `AudioBufferSourceNode` surface used during guided acoustic loopback playback. */
export interface LoopbackSourceNodeLike {
  /** Audio buffer scheduled for playback. */
  buffer: AudioBuffer | null;
  /** Connect to destination or merger input. */
  connect(destination: unknown, outputIndex?: number, inputIndex?: number): void;
  /** Disconnect after completion. */
  disconnect(): void;
  /** Start playback at `when` seconds. */
  start(when?: number): void;
  /** Stop playback immediately. */
  stop(): void;
}

/** Minimal `ScriptProcessorNode` surface used to capture raw render-aligned audio blocks. */
export interface LoopbackProcessorNodeLike {
  /** Callback invoked with each captured audio block. */
  onaudioprocess: ((event: { inputBuffer: { numberOfChannels?: number; getChannelData(channel: number): Float32Array } }) => void) | null;
  /** Connect into destination (through a silent zero-gain sink). */
  connect(destination: unknown, outputIndex?: number, inputIndex?: number): void;
  /** Disconnect after capture finishes. */
  disconnect(): void;
}

/** Minimal `ChannelMergerNode` surface binding capture and reference tap onto one render timeline. */
export interface LoopbackMergerNodeLike {
  /** Connect merger output into the capture node. */
  connect(destination: unknown, outputIndex?: number, inputIndex?: number): void;
  /** Disconnect after capture finishes. */
  disconnect(): void;
}

/** Minimal `AudioWorkletNode` surface for zero-drop render-thread loopback capture. */
export interface LoopbackWorkletNodeLike {
  /** MessagePort exchanging control and completed capture transfers with the worklet. */
  readonly port: {
    /** Handler for captured frames and worklet progress messages. */
    onmessage: ((event: { data: unknown }) => void) | null;
    /** Send a capture control message to the worklet. */
    postMessage(message: unknown): void;
  };
  /** Connect worklet output to the silent sink keeping the pull graph active. */
  connect(destination: unknown): void;
  /** Disconnect from downstream nodes. */
  disconnect(): void;
}

/** Constructor signature for creating a {@link LoopbackWorkletNodeLike}. */
export type LoopbackWorkletNodeConstructorLike = new (
  context: LoopbackAudioContextLike,
  name: string,
  options?: {
    numberOfInputs?: number;
    numberOfOutputs?: number;
    channelCount?: number;
    channelCountMode?: string;
    channelInterpretation?: string;
    processorOptions?: {
      maxSamples: number;
      firstActiveIdx: number;
      onsetThreshold: number;
      totalCaptureSamples: number;
    };
  },
) => LoopbackWorkletNodeLike;

/** Minimal `AudioContext` surface required for guided browser loopback playback & recording. */
export interface LoopbackAudioContextLike {
  /** Active context state. */
  readonly state: string;
  /** Context sample rate in hertz. */
  readonly sampleRate: number;
  /** Current audio hardware time in seconds. */
  readonly currentTime: number;
  /** Destination node. */
  readonly destination: unknown;
  /** Optional AudioWorklet module loader for zero-drop real-time capture. */
  readonly audioWorklet?: {
    /** Load the capture processor module into the audio context. */
    addModule(moduleUrl: string): Promise<void>;
  };
  /** Currently bound sink ID when `AudioContext.sinkId` is exposed by the browser. */
  readonly sinkId?: string | {
    /** Browser sink kind when represented without a device ID. */
    type: "none";
  };
  /** Bind this context to an explicit output sink (`AudioContext.setSinkId`). */
  setSinkId?(sinkId: string | { type: "none" }): Promise<void>;
  /** Optional `sinkchange` event listener registration on this AudioContext. */
  addEventListener?(type: string, listener: () => void): void;
  /** Optional `sinkchange` event listener removal on this AudioContext. */
  removeEventListener?(type: string, listener: () => void): void;
  /** Resume a suspended context. */
  resume(): Promise<void>;
  /** Release audio resources. */
  close(): Promise<void>;
  /** Allocate a mono `AudioBuffer` for stimulus playback. */
  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer;
  /** Create a buffer playback source. */
  createBufferSource(): LoopbackSourceNodeLike;
  /** Wrap the microphone `MediaStream`. */
  createMediaStreamSource(stream: MediaStream): {
    /** Connect the microphone stream to a capture input. */
    connect(dest: unknown, outputIndex?: number, inputIndex?: number): void;
    /** Disconnect the microphone stream after capture. */
    disconnect(): void;
  };
  /** Create a 2-channel merger binding captured audio (ch 0) and probe reference tap (ch 1). */
  createChannelMerger?(numberOfInputs?: number): LoopbackMergerNodeLike;
  /** Create a capture processor node. */
  createScriptProcessor(bufferSize: number, inputChannels: number, outputChannels: number): LoopbackProcessorNodeLike;
  /** Create a zero-gain sink so captured mic audio is never echoed back to speakers. */
  createGain(): {
    /** Gain control for the output keeping the capture graph active. */
    gain: {
      /** Gain applied to the captured signal before the output. */
      value: number;
    };
    /** Connect the silent gain node downstream. */
    connect(dest: unknown, outputIndex?: number, inputIndex?: number): void;
    /** Disconnect the gain node when disposing the capture graph. */
    disconnect(): void;
  };
}

/** Dependencies for executing the guided 3-second browser acoustic loopback capture. */
export interface GuidedLoopbackOptions {
  /** Human-readable output device label (1..=64 chars). */
  outputDeviceLabel: string;
  /** Optional concrete `audiooutput` sink ID to bind via `setSinkId`. */
  outputSinkId?: string | null;
  /** Probe family (`"golay_pair_2048"` by default). */
  probeKind?: AudioLoopbackProbeKind;
  /** Repeat count (`1..=5`, defaults to `3`). */
  repeats?: number;
  /** Optional abort signal cancelling capture and releasing microphone + audio context. */
  signal?: AbortSignal;
  /** Optional capture watchdog deadline in milliseconds (defaults to `planDuration + 3000 ms`). */
  timeoutMs?: number;
  /** Optional scheduling lead before playback start in seconds (defaults to `0.12`). */
  scheduleLeadSeconds?: number;
  /** Optional pre-compiled `WebAssembly.Module`. */
  wasmModule?: WebAssembly.Module;
  /** Optional custom WASM fetcher. */
  fetcher?: BuildLoopbackProbeOptions["fetcher"];
  /** Optional injectable `AudioContext` factory. */
  createContext?: () => LoopbackAudioContextLike;
  /** Optional injected `AudioWorkletNode` constructor for deterministic tests. */
  WorkletNodeCtor?: LoopbackWorkletNodeConstructorLike;
  /** Optional injectable `getUserMedia` requester. */
  requestMic?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  /** Optional observation timestamp for deterministic tests. */
  observedAt?: Date;
}

const registeredLoopbackWorkletContexts = new WeakSet<object>();

/** Return true when this browser exposes Web Audio playback and microphone capture. */
export function supportsBrowserLoopbackCapture(): boolean {
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const hasAudio = typeof (w.AudioContext ?? w.webkitAudioContext) === "function";
  const hasMic = typeof navigator.mediaDevices?.getUserMedia === "function";
  return hasAudio && hasMic;
}

function defaultCreateLoopbackContext(): LoopbackAudioContextLike {
  const w = window as unknown as {
    AudioContext?: new () => LoopbackAudioContextLike;
    webkitAudioContext?: new () => LoopbackAudioContextLike;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) throw new Error("Web Audio API is unavailable in this browser");
  return new Ctor();
}

function defaultRequestMic(constraints: MediaStreamConstraints): Promise<MediaStream> {
  if (typeof navigator.mediaDevices?.getUserMedia !== "function") {
    return Promise.reject(new Error("Microphone capture is unavailable in this browser"));
  }
  return navigator.mediaDevices.getUserMedia(constraints);
}

function locateStimulusBounds(samples: Float32Array): { firstIdx: number; lastIdx: number; threshold: number } {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  const threshold = peak * 0.25;
  let firstIdx = -1;
  let lastIdx = -1;
  for (let i = 0; i < samples.length; i += 1) {
    if (Math.abs(samples[i]) >= threshold) {
      if (firstIdx < 0) firstIdx = i;
      lastIdx = i;
    }
  }
  if (firstIdx < 0 || lastIdx < firstIdx) {
    throw new Error("Generated loopback stimulus contains no active probe chips");
  }
  return { firstIdx, lastIdx, threshold };
}

function verifyAndSliceAlignedCapture(
  rawMic: Float32Array,
  rawRef: Float32Array,
  refStartSample: number,
  stimulus: LoopbackProbeStimulus,
  bounds: { firstIdx: number; lastIdx: number },
): Float32Array {
  if (refStartSample < 0 || refStartSample + stimulus.totalCaptureSamples > rawMic.length) {
    throw new Error("Render-timeline alignment lost: probe playback started before capture began");
  }
  // Verify zero startup clipping across the first 32 active probe chips.
  const onsetCheckCount = Math.min(32, stimulus.samples.length - bounds.firstIdx);
  for (let k = 0; k < onsetCheckCount; k += 1) {
    const expected = stimulus.samples[bounds.firstIdx + k];
    const observed = rawRef[refStartSample + bounds.firstIdx + k];
    if (Math.abs(observed - expected) > 1e-3) {
      throw new Error("Render-timeline alignment check failed at probe onset; retry in a quiet session");
    }
  }
  // Verify zero render dropouts across the final 32 active probe chips.
  const endStart = Math.max(bounds.firstIdx, bounds.lastIdx - 31);
  for (let idx = endStart; idx <= bounds.lastIdx; idx += 1) {
    const expected = stimulus.samples[idx];
    const observed = rawRef[refStartSample + idx];
    if (Math.abs(observed - expected) > 1e-3) {
      throw new Error("Audio capture dropped frames during loopback qualification; retry in a quiet session");
    }
  }
  const aligned = new Float32Array(stimulus.totalCaptureSamples);
  aligned.set(rawMic.subarray(refStartSample, refStartSample + stimulus.totalCaptureSamples));
  return aligned;
}

/**
 * Execute the guided 3-second acoustic round-trip loopback check locally in the browser:
 *
 * 1. Pauses active Fluctara playback sessions so the room starts quiet.
 * 2. Requests microphone access with echo cancellation, noise suppression, and auto-gain
 *    explicitly disabled so the raw acoustic delay is preserved.
 * 3. Creates the `AudioContext` strictly inside the microphone cleanup boundary, binds an
 *    explicit concrete sink via `setSinkId` when supplied, and routes both captured microphone
 *    audio (channel 0) and a silent probe reference tap (channel 1) through one `ChannelMergerNode`
 *    so emitted and captured samples share the exact same Web Audio render timeline.
 * 4. Verifies start alignment and absence of render dropouts, correlates the aligned capture in
 *    Rust WebAssembly, and unconditionally tears down tracks, graph, timer, and context on
 *    completion, abort, timeout, or error.
 */
export async function runGuidedAcousticLoopback(
  options: GuidedLoopbackOptions,
): Promise<AudioLoopbackComponent> {
  const trimmedLabel = options.outputDeviceLabel.trim();
  if (!trimmedLabel || trimmedLabel.length > 64) {
    throw new Error("Select or enter the output device label before starting the loopback check");
  }
  if (options.signal?.aborted) {
    throw new Error("Acoustic loopback check was cancelled");
  }
  if (pauseEveryAudioSession()) {
    await new Promise((resolve) => setTimeout(resolve, SILENCE_SETTLE_MS));
    if (options.signal?.aborted) {
      throw new Error("Acoustic loopback check was cancelled");
    }
  }

  const createContext = options.createContext ?? defaultCreateLoopbackContext;
  const requestMic = options.requestMic ?? defaultRequestMic;

  // Explicitly disable browser AEC/NS/AGC so the raw acoustic round-trip pulse is not cancelled.
  const stream = await requestMic({
    audio: {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });

  let context: LoopbackAudioContextLike | null = null;
  let bufferSource: LoopbackSourceNodeLike | null = null;
  let micSource: { connect(dest: unknown, o?: number, i?: number): void; disconnect(): void } | null = null;
  let merger: LoopbackMergerNodeLike | null = null;
  let workletNode: LoopbackWorkletNodeLike | null = null;
  let processor: LoopbackProcessorNodeLike | null = null;
  let silentSink: { gain: { value: number }; connect(dest: unknown): void; disconnect(): void } | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let abortCleanup: (() => void) | null = null;
  let routeCleanup: (() => void) | null = null;
  let sinkInvalidatedReason: string | null = null;
  let deviceChangeObserved = false;
  const pendingDeviceChecks = new Set<Promise<void>>();
  let captureDeadlineMs = Date.now() + 30_000;

  const teardownGraph = () => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
    if (abortCleanup) {
      abortCleanup();
      abortCleanup = null;
    }
    if (routeCleanup) {
      routeCleanup();
      routeCleanup = null;
    }
    if (workletNode) {
      workletNode.port.onmessage = null;
      try {
        workletNode.port.postMessage({ type: "stop" });
      } catch {
        // Worklet port may already be closed.
      }
    }
    if (processor) {
      processor.onaudioprocess = null;
    }
    if (bufferSource) {
      try {
        bufferSource.stop();
      } catch {
        // Source may already have ended or not started.
      }
      try {
        bufferSource.disconnect();
      } catch {
        // Already disconnected.
      }
      bufferSource = null;
    }
    for (const node of [micSource, merger, workletNode, processor, silentSink]) {
      if (node) {
        try {
          node.disconnect();
        } catch {
          // Already disconnected.
        }
      }
    }
    micSource = null;
    merger = null;
    workletNode = null;
    processor = null;
    silentSink = null;
  };

  try {
    if (options.signal?.aborted) {
      throw new Error("Acoustic loopback check was cancelled");
    }

    // Construct AudioContext strictly inside the stream cleanup boundary.
    context = createContext();

    let boundSinkId: string | null = null;
    if (options.outputSinkId !== undefined && options.outputSinkId !== null) {
      const binding = await bindContextOutputSink(context, options.outputSinkId);
      if (!binding.bound || !binding.sinkId) {
        throw new Error(binding.reason ?? "Could not bind AudioContext to selected output sink");
      }
      boundSinkId = binding.sinkId;
    }

    if (context.state === "suspended") {
      await context.resume();
    }
    if (options.signal?.aborted) {
      throw new Error("Acoustic loopback check was cancelled");
    }

    const sampleRateHz = Math.trunc(context.sampleRate);
    const stimulus = await buildLoopbackProbeStimulus({
      sampleRateHz,
      probeKind: options.probeKind,
      repeats: options.repeats,
      wasmModule: options.wasmModule,
      fetcher: options.fetcher,
    });
    if (options.signal?.aborted) {
      throw new Error("Acoustic loopback check was cancelled");
    }

    const bounds = locateStimulusBounds(stimulus.samples);
    const leadSeconds =
      typeof options.scheduleLeadSeconds === "number" &&
      Number.isFinite(options.scheduleLeadSeconds) &&
      options.scheduleLeadSeconds >= 0
        ? options.scheduleLeadSeconds
        : LOOPBACK_DEFAULT_SCHEDULE_LEAD_SECONDS;
    const timeoutMs =
      typeof options.timeoutMs === "number" && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? options.timeoutMs
        : Math.ceil((stimulus.durationS + leadSeconds + 3.0) * 1000);

    if (typeof context.createChannelMerger !== "function") {
      throw new Error(
        "Web Audio ChannelMergerNode is required for render-timeline-locked loopback capture",
      );
    }
    const captureMarginSamples = Math.ceil((leadSeconds + 1.5) * sampleRateHz);
    const maxRawSamples = stimulus.totalCaptureSamples + captureMarginSamples;

    micSource = context.createMediaStreamSource(stream);
    silentSink = context.createGain();
    silentSink.gain.value = 0;

    const playBuffer = context.createBuffer(1, stimulus.samples.length, sampleRateHz);
    playBuffer.getChannelData(0).set(stimulus.samples);
    bufferSource = context.createBufferSource();
    bufferSource.buffer = playBuffer;

    merger = context.createChannelMerger(2);

    const WorkletCtor: LoopbackWorkletNodeConstructorLike | null =
      options.WorkletNodeCtor ??
      (typeof globalThis !== "undefined" &&
      typeof (globalThis as { AudioWorkletNode?: unknown }).AudioWorkletNode === "function"
        ? ((globalThis as unknown as { AudioWorkletNode: LoopbackWorkletNodeConstructorLike })
            .AudioWorkletNode)
        : null);
    const useAudioWorklet = Boolean(context.audioWorklet && WorkletCtor);
    if (useAudioWorklet && context.audioWorklet && WorkletCtor) {
      if (!registeredLoopbackWorkletContexts.has(context)) {
        const verifiedWorkletUrl = await verifyRuntimeModule(
          LOOPBACK_CAPTURE_WORKLET_MODULE_PATH,
          options.fetcher,
        );
        await context.audioWorklet.addModule(verifiedWorkletUrl);
        registeredLoopbackWorkletContexts.add(context);
      }
      if (options.signal?.aborted) {
        throw new Error("Acoustic loopback check was cancelled");
      }
      workletNode = new WorkletCtor(context, LOOPBACK_CAPTURE_WORKLET_PROCESSOR_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 2,
        channelCountMode: "explicit",
        channelInterpretation: "discrete",
        processorOptions: {
          maxSamples: maxRawSamples,
          firstActiveIdx: bounds.firstIdx,
          onsetThreshold: bounds.threshold,
          totalCaptureSamples: stimulus.totalCaptureSamples,
        },
      });
    } else {
      processor = context.createScriptProcessor(2048, 2, 1);
    }

    const activeContext = context;
    const activeWorklet = workletNode;
    const activeProcessor = processor;
    const activeSource = bufferSource;

    const alignedCapture = await new Promise<Float32Array>((resolve, reject) => {
      let settled = false;
      const doneResolve = (buf: Float32Array) => {
        if (settled) return;
        settled = true;
        teardownGraph();
        resolve(buf);
      };
      const doneReject = (err: Error) => {
        if (settled) return;
        settled = true;
        teardownGraph();
        reject(err);
      };

      captureDeadlineMs = Date.now() + timeoutMs;
      timeoutId = setTimeout(() => {
        doneReject(new Error("Audio capture timed out before the loopback probe completed"));
      }, timeoutMs);

      if (options.signal) {
        const onAbort = () => doneReject(new Error("Acoustic loopback check was cancelled"));
        if (options.signal.aborted) {
          onAbort();
          return;
        }
        options.signal.addEventListener("abort", onAbort, { once: true });
        abortCleanup = () => options.signal?.removeEventListener("abort", onAbort);
      }

      if (boundSinkId !== null) {
        const expectedSink = boundSinkId;
        const invalidateRoute = (reason: string) => {
          sinkInvalidatedReason = reason;
          doneReject(new Error(reason));
        };
        const initialErr = verifyBoundSinkUnchanged(activeContext, expectedSink);
        if (initialErr !== null) {
          invalidateRoute(initialErr);
          return;
        }
        const onSinkChange = () => {
          const err =
            verifyBoundSinkUnchanged(activeContext, expectedSink) ??
            "Audio output route changed during loopback capture; repeat the check on the active sink";
          invalidateRoute(err);
        };
        const onDeviceChange = () => {
          deviceChangeObserved = true;
          const check = listAudioOutputSinks()
            .then((sinks) => {
              const stillPresent = sinks.some(
                (s) => s.concrete && s.deviceId.trim() === expectedSink,
              );
              if (!stillPresent) {
                invalidateRoute(
                  "Pinned audio output sink disconnected during loopback capture",
                );
              }
            })
            .catch(() => {
              invalidateRoute(
                "Audio output devices changed while loopback capture was in progress",
              );
            });
          pendingDeviceChecks.add(check);
          void check.finally(() => {
            pendingDeviceChecks.delete(check);
          });
        };
        activeContext.addEventListener?.("sinkchange", onSinkChange);
        const mediaEvents =
          typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
        mediaEvents?.addEventListener?.("devicechange", onDeviceChange);
        routeCleanup = () => {
          activeContext.removeEventListener?.("sinkchange", onSinkChange);
          mediaEvents?.removeEventListener?.("devicechange", onDeviceChange);
        };
      }

      if (activeWorklet) {
        activeWorklet.port.onmessage = (event) => {
          if (settled) return;
          const payload = event.data as
            | {
                type?: "complete";
                startIdx?: number;
                frameGaps?: number;
                mic?: Float32Array;
                ref?: Float32Array;
              }
            | { type?: "error"; message?: string }
            | null;
          if (!payload || payload.type === "error") {
            doneReject(new Error(payload?.message ?? "Acoustic loopback capture failed"));
            return;
          }
          if (payload.type === "complete") {
            if (typeof payload.frameGaps === "number" && payload.frameGaps > 0) {
              doneReject(
                new Error(
                  "Audio capture dropped frames during loopback qualification; retry in a quiet session",
                ),
              );
              return;
            }
            if (
              typeof payload.startIdx !== "number" ||
              !(payload.mic instanceof Float32Array) ||
              !(payload.ref instanceof Float32Array)
            ) {
              doneReject(new Error("Malformed AudioWorklet loopback capture payload"));
              return;
            }
            try {
              doneResolve(
                verifyAndSliceAlignedCapture(
                  payload.mic,
                  payload.ref,
                  payload.startIdx,
                  stimulus,
                  bounds,
                ),
              );
            } catch (err) {
              doneReject(err instanceof Error ? err : new Error(String(err)));
            }
          }
        };

        micSource!.connect(merger!, 0, 0);
        activeSource.connect(merger!, 0, 1);
        merger!.connect(activeWorklet);
        activeWorklet.connect(silentSink!);
      } else if (activeProcessor) {
        const rawMic = new Float32Array(maxRawSamples);
        const rawRef = new Float32Array(maxRawSamples);
        let writeOffset = 0;
        let refStartSample: number | null = null;

        activeProcessor.onaudioprocess = (event) => {
          if (settled) return;
          const micChunk = event.inputBuffer.getChannelData(0);
          const take = Math.min(rawMic.length - writeOffset, micChunk.length);
          if (take <= 0) {
            doneReject(new Error("Loopback reference probe was not observed within the capture window"));
            return;
          }
          rawMic.set(micChunk.subarray(0, take), writeOffset);

          const refChunk = event.inputBuffer.getChannelData(1);
          rawRef.set(refChunk.subarray(0, take), writeOffset);
          if (refStartSample === null) {
            for (let i = 0; i < take; i += 1) {
              if (Math.abs(refChunk[i]) >= bounds.threshold) {
                const detectedIdx = writeOffset + i;
                const computedStart = detectedIdx - bounds.firstIdx;
                if (computedStart < 0) {
                  doneReject(
                    new Error(
                      "Render-timeline alignment lost: probe playback started before capture began",
                    ),
                  );
                  return;
                }
                refStartSample = computedStart;
                break;
              }
            }
          }

          writeOffset += take;

          if (refStartSample !== null && writeOffset >= refStartSample + stimulus.totalCaptureSamples) {
            try {
              doneResolve(
                verifyAndSliceAlignedCapture(rawMic, rawRef, refStartSample, stimulus, bounds),
              );
            } catch (err) {
              doneReject(err instanceof Error ? err : new Error(String(err)));
            }
          } else if (writeOffset >= rawMic.length) {
            doneReject(new Error("Loopback reference probe was not observed within the capture window"));
          }
        };

        micSource!.connect(merger!, 0, 0);
        activeSource.connect(merger!, 0, 1);
        merger!.connect(activeProcessor);
        activeProcessor.connect(silentSink!);
      }

      silentSink!.connect(activeContext.destination);
      activeSource.connect(activeContext.destination);
      activeSource.start(activeContext.currentTime + leadSeconds);
    });

    const awaitObservedDeviceChecks = async (expectedSink: string): Promise<void> => {
      if (sinkInvalidatedReason !== null) {
        throw new Error(sinkInvalidatedReason);
      }
      if (!deviceChangeObserved && pendingDeviceChecks.size === 0) {
        return;
      }
      const finalCheck = listAudioOutputSinks()
        .then((sinks) => {
          const stillPresent = sinks.some(
            (s) => s.concrete && s.deviceId.trim() === expectedSink,
          );
          if (!stillPresent) {
            const reason = "Pinned audio output sink disconnected during loopback capture";
            if (sinkInvalidatedReason === null) {
              sinkInvalidatedReason = reason;
            }
            throw new Error(reason);
          }
        })
        .catch((err: unknown) => {
          const reason =
            err instanceof Error && err.message.length > 0
              ? err.message
              : "Audio output devices changed while loopback capture was in progress";
          if (sinkInvalidatedReason === null) {
            sinkInvalidatedReason = reason;
          }
          throw new Error(reason);
        });
      const checks = [...pendingDeviceChecks, finalCheck];
      const remainingMs = Math.max(1, captureDeadlineMs - Date.now());
      await new Promise<void>((resolve, reject) => {
        let done = false;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const onAbort = () => {
          if (done) return;
          done = true;
          if (timer !== null) clearTimeout(timer);
          reject(new Error("Acoustic loopback check was cancelled"));
        };
        if (options.signal?.aborted) {
          onAbort();
          return;
        }
        options.signal?.addEventListener("abort", onAbort, { once: true });
        timer = setTimeout(() => {
          if (done) return;
          done = true;
          options.signal?.removeEventListener("abort", onAbort);
          reject(new Error("Audio output device recheck timed out after devicechange"));
        }, remainingMs);
        Promise.all(checks).then(
          () => {
            if (done) return;
            done = true;
            if (timer !== null) clearTimeout(timer);
            options.signal?.removeEventListener("abort", onAbort);
            resolve();
          },
          (err: unknown) => {
            if (done) return;
            done = true;
            if (timer !== null) clearTimeout(timer);
            options.signal?.removeEventListener("abort", onAbort);
            reject(err instanceof Error ? err : new Error(String(err)));
          },
        );
      });
      if (sinkInvalidatedReason !== null) {
        throw new Error(sinkInvalidatedReason);
      }
    };

    if (boundSinkId !== null) {
      await awaitObservedDeviceChecks(boundSinkId);
      const postCaptureErr = verifyBoundSinkUnchanged(context, boundSinkId);
      if (postCaptureErr !== null) {
        throw new Error(postCaptureErr);
      }
    }

    const receipt = await analyzeLoopbackCaptureWithWasm({
      recorded: alignedCapture,
      sampleRateHz,
      outputDeviceLabel: trimmedLabel,
      outputSinkId: boundSinkId,
      probeKind: options.probeKind,
      repeats: options.repeats,
      observedAt: options.observedAt,
      wasmModule: options.wasmModule,
      fetcher: options.fetcher,
    });

    if (boundSinkId !== null) {
      await awaitObservedDeviceChecks(boundSinkId);
      const preReturnErr = verifyBoundSinkUnchanged(context, boundSinkId);
      if (preReturnErr !== null) {
        throw new Error(preReturnErr);
      }
    }
    return receipt;
  } finally {
    teardownGraph();
    for (const track of stream.getTracks()) {
      track.stop();
    }
    if (context && context.state !== "closed") {
      await context.close();
    }
  }
}
