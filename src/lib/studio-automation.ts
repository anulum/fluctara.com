// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Scene-relative volume automation
import type { StoppableAudioSource } from "./noise-stream";
import { connectSignalNodes, describeSignalNode, disconnectSignalNode } from "./signal-graph";

/** A scene-relative knot; rule describes interpolation arriving at this knot. */
export interface VolumePoint {
  /** Nonnegative integer frame relative to the scene start. */
  readonly frame: number;
  /** Attenuation-only multiplier, including zero for silence. */
  readonly value: number;
  /** Hold the preceding value until this frame, or interpolate linearly to it. */
  readonly rule: "step" | "linear";
}

/** Evaluate the exact authored multiplier, holding the final knot during an outgoing tail. */
export function volumeAt(points: readonly VolumePoint[], frame: number): number {
  let previous = points[0];
  for (const next of points.slice(1)) {
    if (frame < next.frame) {
      if (next.rule === "step") return previous.value;
      const progress = Math.max(0, (frame - previous.frame) / (next.frame - previous.frame));
      return previous.value + (next.value - previous.value) * progress;
    }
    previous = next;
  }
  return previous.value;
}

/** Schedule authored frame knots in the audio clock, reconstructing a ramp after a seek.
 * A step is placed just below its integer sample timestamp. Adding seconds to an
 * anchor can round above that sample and defer a step by one whole frame; the
 * representational offset preserves the intended arriving-frame rule.
 */
export function scheduleVolume(param: AudioParam, points: readonly VolumePoint[], anchorS: number,
  offsetFrame: number, sampleRate: number): void {
  param.setValueAtTime(volumeAt(points, offsetFrame), anchorS);
  const anchorFrame = Math.round(anchorS * sampleRate);
  for (const point of points) {
    if (point.frame <= offsetFrame) continue;
    const time = (anchorFrame + point.frame - offsetFrame) / sampleRate;
    if (point.rule === "linear") param.linearRampToValueAtTime(point.value, time);
    else param.setValueAtTime(point.value, Math.max(0, time - Number.EPSILON * Math.max(1, time)));
  }
}

/** Wrap one existing voice without changing its phase, carrier or crossfade envelope.
 * The extra multiplier precedes the player's boundary gain. Legacy voices with
 * no authored automation are left untouched by the caller. Disconnection owns
 * both the original source and this multiplier, including abandoned seek graphs.
 */
export function automateSceneSource(source: StoppableAudioSource, context: AudioContext,
  points: readonly VolumePoint[], offsetMs: number): StoppableAudioSource {
  const gain = context.createGain();
  describeSignalNode(context, gain, { role: "automation-gain", source: null, declaredOutputChannels: null,
    configuration: { offsetFrame: Math.round(offsetMs * context.sampleRate / 1000), knotCount: points.length } });
  source.connect(gain);
  return {
    connect: (destination) => connectSignalNodes(context, gain, destination),
    disconnect: () => { source.disconnect(); disconnectSignalNode(gain); },
    start: (when) => {
      scheduleVolume(gain.gain, points, when, Math.round(offsetMs * context.sampleRate / 1000), context.sampleRate);
      source.start?.(when);
    },
    stop: (when) => { source.stop(when); },
  };
}
