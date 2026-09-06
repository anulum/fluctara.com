// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Player-owned ambient bed adapter
//
// Everything ambient lives here. The player delegates four lifecycle moments and
// keeps no knowledge of beds, so a plan without an ambient configuration builds
// exactly the graph it built before: no node, no worklet load, no listener.
//
// The bed joins at the master gain, upstream of the channel route, so it passes
// through the same master and route the carrier does rather than acquiring a
// second output path of its own.

import {
  AmbientController,
  type AmbientAnchor,
  type AmbientConsumption,
  type AmbientStatus,
} from "./controller";
import { createAmbientStream } from "./stream";
import type { AmbientSource } from "./contracts";
import { MIN_BED_GAIN_DB } from "./contracts";
import type { WireCarrier } from "./carrier";

export { MIN_BED_GAIN_DB };

/** Schema identifier for a plan's ambient configuration. */
export const PLAN_AMBIENT_VERSION = "fluctara.plan-ambient.v1" as const;

/** Quietest bed the configuration may ask for before it is simply off. */

/** Ramp used when the bed's level changes while it is playing. */
export const LEVEL_RAMP_S = 0.25;

/** Rates the ambient stream and the tonal engine both support. */
export const SUPPORTED_BED_RATES: readonly number[] = [44_100, 48_000];

/** Versioned, optional ambient configuration carried on a plan. */
export interface AmbientPlanConfigV1 {
  version: typeof PLAN_AMBIENT_VERSION;
  source: AmbientSource;
  /**
   * Bed level in decibels at the master bus. Attenuation only: a bed may never
   * be louder than the carrier bus it joins, and raising it is the one way a bed
   * could reduce carrier headroom.
   */
  gainDb: number;
}

/** Raised when a plan's ambient configuration cannot be honoured. */
export class AmbientConfigError extends Error {}

/**
 * Check a bed level on its own.
 *
 * @throws AmbientConfigError when the level is not a finite attenuation within
 * the range a bed may occupy.
 */
export function validateBedGain(gainDb: number): void {
  if (!Number.isFinite(gainDb) || gainDb > 0 || gainDb < MIN_BED_GAIN_DB) {
    throw new AmbientConfigError("Ambient bed gain must be an attenuation");
  }
}

/**
 * Check a plan's ambient configuration before any node is created.
 *
 * @throws AmbientConfigError when the version is unknown, the gain is not an
 * attenuation, or the source is missing the fields the catalogue guarantees.
 */
export function validateAmbientPlanConfig(config: AmbientPlanConfigV1): void {
  if (config.version !== PLAN_AMBIENT_VERSION) {
    throw new AmbientConfigError("Unknown ambient configuration version");
  }
  validateBedGain(config.gainDb);
  const source = config.source;
  if (!source || typeof source.source_id !== "string" || source.source_id.length === 0 ||
      typeof source.source_version !== "string" || source.source_version.length === 0 ||
      !Number.isFinite(source.approved_use_window_seconds) ||
      source.approved_use_window_seconds <= 0) {
    throw new AmbientConfigError("Ambient source is incomplete");
  }
}

/** The four moments the player delegates, and nothing else. */
export interface BedAdapter {
  /** True once the bed is connected and its controller has custody. */
  readonly attached: boolean;
  /** The source this bed is currently configured for. */
  readonly sourceId: string;
  /**
   * Build the bed and join it to `master`.
   *
   * Deliberately not awaited by the player: loading the worklet is asynchronous
   * and the carrier must never wait for it. A rejection here silences the bed
   * and leaves the carrier untouched. Concurrent calls share one attachment;
   * Stop, seek and source replacement invalidate earlier pending loads.
   */
  attach(master: GainNode, anchor: AmbientAnchor, epoch: number, revision: number): Promise<void>;
  /**
   * Move the bed to a new master and restart its custody at a new content
   * frame. This is the seek row of the transport table: the old bed is aborted
   * and flushed, and the carrier may resume before the new one is ready.
   *
   * Not awaited by the player, for the same reason `attach` is not.
   */
  reanchor(master: GainNode, anchor: AmbientAnchor, epoch: number, revision: number): Promise<void>;
  /** Ramp the bed to a new attenuation without disturbing its custody. */
  setLevel(gainDb: number, rampS?: number): void;
  /**
   * Replace the bed's source, ramping down before custody changes and back up
   * once the new one connects. Stop and newer selections cancel the transition.
   * The carrier's phase and epoch are untouched: a
   * source change is not a transport event.
   */
  replaceSource(
    next: AmbientPlanConfigV1,
    master: GainNode,
    anchor: AmbientAnchor,
    epoch: number,
    revision: number,
  ): Promise<void>;
  /**
   * Reject the bed when the output route stops preserving channel identity.
   *
   * The bed joins at the master, upstream of the route, so a route that sums or
   * swaps channels remaps it as well. The card forbids a silent remap, and
   * without a qualification covering the new route the only honest answer is to
   * drop the bed and say so.
   */
  routeChanged(preservesChannelIdentity: boolean): void;
  /**
   * Revalidate source custody before a suspended context is resumed.
   *
   * The controller's own contract requires this: resuming without it can carry
   * a bed whose catalogue entry has since been withdrawn. False means the bed
   * is gone; the carrier resumes either way.
   */
  prepareForResume(): Promise<boolean>;
  /**
   * What the bed has played, or null when it holds no custody.
   *
   * Consumed-frame evidence the card asks to be recorded separately from source
   * and probe qualification; it survives no longer than the custody it describes,
   * so a caller that needs it after a stop must read it before.
   */
  consumption(): AmbientConsumption | null;
  /** Cancel pending loads and fades, then release the bed; the carrier keeps playing. */
  stop(): void;
  /** Release every owned node and listener. */
  dispose(): void;
}

/**
 * Create the adapter for one plan's ambient configuration.
 *
 * @param context - The player's own audio context; the adapter never creates one.
 * @param initial - The plan's ambient configuration, including the level it asks for.
 * @param observe - Receives every custody status change.
 * @param onAttached - Receives the bed's own gain node, before the master bus.
 * @param carrier - The carrier the bed will play under. Supplying it makes the
 * server decide the bed's level from the schedule rather than take the plan's
 * word for it; omitting it keeps the older request, which declares no carrier and
 * so leaves the level enforced by nothing but this client.
 * @throws AmbientConfigError when the configuration is not one that can be
 * honoured; the caller has then built no ambient nodes at all.
 */
export function createBedAdapter(
  context: AudioContext,
  initial: AmbientPlanConfigV1,
  observe: (status: AmbientStatus) => void,
  onAttached?: (gain: GainNode) => void,
  carrier?: WireCarrier,
): BedAdapter {
  validateAmbientPlanConfig(initial);
  let config = initial;
  let gain: GainNode | undefined;
  let node: AudioWorkletNode | undefined;
  let controller: AmbientController | undefined;
  let disposed = false;
  let generation = 0;

  /**
   * Move the bed's gain to a level, without touching custody or configuration.
   *
   * Shared by the caller's `setLevel` and by the level the server admits. The
   * configuration keeps the level the *plan* asked for either way: a bed the
   * server clamped under one carrier must ask for its own level again under the
   * next, not inherit a reduction that was never about it.
   */
  const rampTo = (gainDb: number, rampS: number): void => {
    if (!gain) return;
    const target = 10 ** (gainDb / 20);
    const now = context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(target, now + rampS);
  };
  let attaching = false;
  let cancelFade: (() => void) | undefined;

  function release(): void {
    generation += 1;
    cancelFade?.();
    attaching = false;
    controller?.dispose();
    controller = undefined;
    node?.disconnect();
    node = undefined;
    gain?.disconnect();
    gain = undefined;
  }

  /** Wait on the audio clock; Stop or a superseding transition releases the wait. */
  function finishFade(endTime: number): Promise<void> {
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout>;
      const finish = () => {
        clearTimeout(timer);
        if (cancelFade === finish) cancelFade = undefined;
        resolve();
      };
      const check = () => {
        if (context.state !== "running" || context.currentTime >= endTime) finish();
        else timer = setTimeout(check, Math.max(10, (endTime - context.currentTime) * 1000));
      };
      cancelFade = finish;
      check();
    });
  }

  return {
    get attached(): boolean {
      return controller !== undefined;
    },
    get sourceId(): string {
      return config.source.source_id;
    },
    async attach(
      master: GainNode,
      anchor: AmbientAnchor,
      epoch: number,
      revision: number,
    ): Promise<void> {
      if (disposed || controller || attaching) return;
      if (!SUPPORTED_BED_RATES.includes(context.sampleRate)) {
        // A device change can hand the player a context at a rate the bed
        // stream cannot serve. Refusing here keeps the carrier's own
        // output-change policy in charge and never rearms a bed silently.
        throw new AmbientConfigError("Unsupported ambient sample rate");
      }
      const request = generation;
      attaching = true;
      let stream: AudioWorkletNode;
      try {
        stream = await createAmbientStream(context);
      } catch (error) {
        // An obsolete load must not stop a replacement through the caller's catch.
        if (request !== generation) return;
        throw error;
      } finally {
        if (request === generation) attaching = false;
      }
      // The player may have stopped while the worklet was loading. Building the
      // rest now would leave a bed attached to a graph nobody is using.
      if (disposed || request !== generation) {
        stream.disconnect();
        return;
      }
      node = stream;
      gain = context.createGain();
      const target = 10 ** (config.gainDb / 20);
      gain.gain.value = target;
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.linearRampToValueAtTime(target, context.currentTime + LEVEL_RAMP_S);
      node.connect(gain);
      gain.connect(master);
      // Evidence seam, the bed's counterpart to onSceneArmed: the reported node
      // is the bed's own gain, before the master bus. Connecting a sink to it
      // observes the bed alone and the master still receives exactly what it
      // received before, because a node may feed more than one destination.
      onAttached?.(gain);
      // The bed is built at the level the plan asked for, but nothing is audible
      // yet: the queue is empty and the worklet emits silence until the first
      // chunk arrives. That chunk carries the level the server admitted, and it
      // is applied before its PCM reaches the worklet — so a level the server
      // lowered is never briefly heard at the level that was asked for.
      controller = new AmbientController(context, node, observe, (gainDb) => {
        // Deliberately not `setLevel`: that is the caller's entry point and it
        // invalidates any fade in flight by bumping the generation, which would
        // make this attach — the very one that asked the question — obsolete on
        // its own answer. This only moves the gain, and only while the custody
        // that was granted the level is still the live one.
        if (request === generation) rampTo(gainDb, LEVEL_RAMP_S);
      });
      controller.start(config.source, epoch, revision, anchor,
        carrier === undefined ? undefined : { carrier, requestedGainDb: config.gainDb });
    },
    async reanchor(
      master: GainNode,
      anchor: AmbientAnchor,
      epoch: number,
      revision: number,
    ): Promise<void> {
      if (disposed) return;
      // Abort and flush before anything new is built: the old bed is anchored to
      // a content frame nobody is at any more, and to a master about to go.
      controller?.stop();
      release();
      await this.attach(master, anchor, epoch, revision);
    },
    setLevel(gainDb: number, rampS = LEVEL_RAMP_S): void {
      validateBedGain(gainDb);
      if (cancelFade) {
        generation += 1;
        cancelFade();
      }
      config = { ...config, gainDb };
      rampTo(gainDb, rampS);
    },
    async replaceSource(
      next: AmbientPlanConfigV1,
      master: GainNode,
      anchor: AmbientAnchor,
      epoch: number,
      revision: number,
    ): Promise<void> {
      if (disposed) return;
      validateAmbientPlanConfig(next);
      generation += 1;
      cancelFade?.();
      const request = generation;
      if (gain) {
        const now = context.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0, now + LEVEL_RAMP_S);
        await finishFade(now + LEVEL_RAMP_S);
        if (request !== generation) return;
      }
      controller?.stop();
      release();
      config = next;
      await this.attach(master, anchor, epoch, revision);
    },
    consumption(): AmbientConsumption | null {
      return controller?.consumption() ?? null;
    },
    routeChanged(preservesChannelIdentity: boolean): void {
      if (preservesChannelIdentity || (!controller && !attaching)) return;
      observe({
        state: "stopped",
        message:
          "The bed was dropped because the output route no longer preserves channel identity.",
        reservedBytes: 0,
        pendingRequests: 0,
      });
      controller?.stop();
      release();
    },
    async prepareForResume(): Promise<boolean> {
      if (!controller) return false;
      const current = controller;
      const request = generation;
      const fresh = await current.revalidateSource();
      if (request !== generation || current !== controller) return false;
      if (!fresh) {
        current.stop();
        release();
      }
      return fresh;
    },
    stop(): void {
      controller?.stop();
      release();
    },
    dispose(): void {
      disposed = true;
      release();
    },
  };
}
