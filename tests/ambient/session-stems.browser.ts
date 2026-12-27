// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Component stems and the complete output of one run, frame-aligned
//
// A3 requires component stems to be proved against the actual complete carrier
// before anything is qualified from them. This captures both in the SAME run and
// on the SAME frame window: each scene at its own gain, before the master bus,
// and the complete output after master and route. A second rendering of the same
// plan would not do, because it would be a different set of samples.
//
// The graph is scenes → sceneGain → master → route → analyser → outputNode, so
// for an identity route the relation the caller can check is
// complete[channel] === masterVolume * Σ stems[channel], within float tolerance.

import { createSessionPlayer } from "../../src/lib/session-player";
import { validateScene, type SessionPlan } from "../../src/lib/session-plans";
import type { BedAdmission } from "../../src/lib/ambient/headroom";
import type { ChannelRouteReceipt } from "../../src/lib/channel-route";
import type { StemCaptureResult } from "./stem-sum";

export type { StemCaptureResult, StemWindow, StemSumReport } from "./stem-sum";
export { stemSumError } from "./stem-sum";

interface CapturedWindow {
  start: number;
  frames: number;
  count: number;
  left: Float32Array;
  right: Float32Array;
}

interface StemCapture {
  index: number;
  cycle: number;
  sink: AudioWorkletNode;
  window: Promise<CapturedWindow>;
}

/** Lead before the shared capture window opens, in seconds. */
const ARM_LEAD_S = 0.25;

function captureWindow(sink: AudioWorkletNode): Promise<CapturedWindow> {
  return new Promise<CapturedWindow>((resolve, reject) => {
    sink.port.onmessage = ({ data }: MessageEvent<CapturedWindow & { error?: string }>) => {
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
  });
}

/**
 * Capture every armed scene and the complete output over one shared window.
 *
 * The window is opened after the player has started and is placed so it spans a
 * scene boundary, because the card refuses evidence drawn from steady tails
 * alone: the crossfade is where a component sum is most likely to disagree with
 * the whole.
 *
 * @throws when the rate, frame count or a scene body is not one this harness
 * accepts, or when the capture does not complete within its own deadline.
 */
export async function captureSessionStems(
  inputPlan: SessionPlan,
  rate: 44100 | 48000,
  frames: number,
): Promise<StemCaptureResult> {
  const plan = structuredClone(inputPlan);
  if ((rate !== 44100 && rate !== 48000) || !Number.isSafeInteger(frames) || frames < 1 ||
      frames > rate * 40) throw new Error("Invalid stem capture window");
  for (const scene of plan.scenes) {
    validateScene(scene);
    if (scene.body.type !== "binaural" && scene.body.type !== "isochronic") {
      throw new Error("Stem capture requires binaural or isochronic scenes");
    }
  }
  const context = new AudioContext({ sampleRate: rate });
  let player: ReturnType<typeof createSessionPlayer> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const stems: StemCapture[] = [];
  const routes: ChannelRouteReceipt[] = [];
  let complete: AudioWorkletNode | undefined;
  // A plan carrying a bed is only captured once the bed is actually connected:
  // attachment is asynchronous and deliberately not awaited by the player, so
  // opening the window on `start()` alone would capture a run without one and
  // report agreement that the bed never took part in.
  const expectsBed = plan.ambient !== undefined;
  let bedSink: AudioWorkletNode | undefined;
  let bedWindow: Promise<CapturedWindow> | undefined;
  const admissions: BedAdmission[] = [];
  let announceBed: () => void = () => undefined;
  const bedAttached = new Promise<void>((resolve) => { announceBed = resolve; });
  try {
    await context.audioWorklet.addModule("/plan-capture-worklet.js");
    const makeSink = (): AudioWorkletNode => {
      const sink = new AudioWorkletNode(context, "session-plan-capture",
        { channelCount: 2, channelCountMode: "explicit" });
      // The capture processor writes no output samples, so this is silent.
      sink.connect(context.destination);
      return sink;
    };
    complete = makeSink();
    const completeWindow = captureWindow(complete);
    void completeWindow.catch(() => undefined);
    player = createSessionPlayer(plan, {
      contextFactory: () => context,
      outputNode: complete,
      onRouteReceipt: (receipt) => routes.push(receipt),
      onAmbientAdmission: (admission) => admissions.push(admission),
      onBedAttached: (gain) => {
        const sink = makeSink();
        // An extra destination on the bed's own gain, before the master. What
        // the master receives is unchanged; a node may feed both.
        gain.connect(sink);
        bedSink = sink;
        bedWindow = captureWindow(sink);
        void bedWindow.catch(() => undefined);
        announceBed();
      },
      onSceneArmed: ({ index, cycle, gain }) => {
        const sink = makeSink();
        // An extra destination on the scene's gain. The master still receives
        // exactly what it received before, because a node may feed both.
        gain.connect(sink);
        const window = captureWindow(sink);
        void window.catch(() => undefined);
        stems.push({ index, cycle, sink, window });
      },
    });
    await player.start();
    if (expectsBed) {
      const refused = admissions.find((admission) => admission.outcome === "refused");
      if (refused !== undefined) {
        // Fail with the policy's own words rather than waiting for a bed that
        // was never going to attach.
        throw new Error(`Ambient bed refused: ${refused.reason}`);
      }
      await Promise.race([
        bedAttached,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Ambient bed never attached")), 120_000)),
      ]);
    }

    const startFrame = Math.ceil((context.currentTime + ARM_LEAD_S) * rate);
    const request = { start: startFrame, frames };
    complete.port.postMessage(request);
    for (const stem of stems) stem.sink.port.postMessage(request);
    bedSink?.port.postMessage(request);

    const settled = new Promise<never>((_, reject) => {
      deadline = setTimeout(
        () => reject(new Error("Stem capture timed out")),
        (frames / rate) * 1_000 + 20_000,
      );
    });
    const [completed, bedCaptured, ...captured] = await Promise.race([
      Promise.all([
        completeWindow,
        bedWindow ?? Promise.resolve(undefined),
        ...stems.map((stem) => stem.window),
      ]),
      settled,
    ]);
    for (const window of [completed, ...(bedCaptured ? [bedCaptured] : []), ...captured]) {
      if (window.count !== frames || window.left.length !== frames ||
          !window.left.every(Number.isFinite) || !window.right.every(Number.isFinite)) {
        throw new Error("Incomplete stem capture");
      }
    }
    const applied = routes[routes.length - 1];
    if (applied === undefined) throw new Error("No route receipt was issued for the capture");
    return {
      rate,
      frames,
      startFrame,
      masterVolume: plan.masterVolume,
      route: {
        mode: applied.route.mode,
        pan: applied.route.pan,
        preservesChannelIdentity: applied.preservesChannelIdentity,
      },
      complete: { left: Array.from(completed.left), right: Array.from(completed.right) },
      bed: bedCaptured === undefined
        ? undefined
        : { left: Array.from(bedCaptured.left), right: Array.from(bedCaptured.right) },
      stems: captured.map((window, position) => ({
        index: stems[position].index,
        cycle: stems[position].cycle,
        left: Array.from(window.left),
        right: Array.from(window.right),
      })),
    };
  } finally {
    clearTimeout(deadline);
    player?.dispose();
    for (const stem of stems) { stem.sink.disconnect(); stem.sink.port.close(); }
    bedSink?.disconnect();
    bedSink?.port.close();
    complete?.disconnect();
    complete?.port.close();
    if (context.state !== "closed") await context.close();
  }
}
