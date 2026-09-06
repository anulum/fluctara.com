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

import { AmbientController, type AmbientAnchor, type AmbientStatus } from "./controller";
import { createAmbientStream } from "./stream";
import type { AmbientSource } from "./contracts";

/** Schema identifier for a plan's ambient configuration. */
export const PLAN_AMBIENT_VERSION = "fluctara.plan-ambient.v1" as const;

/** Quietest bed the configuration may ask for before it is simply off. */
export const MIN_BED_GAIN_DB = -60;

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
 * Check a plan's ambient configuration before any node is created.
 *
 * @throws AmbientConfigError when the version is unknown, the gain is not an
 * attenuation, or the source is missing the fields the catalogue guarantees.
 */
export function validateAmbientPlanConfig(config: AmbientPlanConfigV1): void {
  if (config.version !== PLAN_AMBIENT_VERSION) {
    throw new AmbientConfigError("Unknown ambient configuration version");
  }
  if (!Number.isFinite(config.gainDb) || config.gainDb > 0 || config.gainDb < MIN_BED_GAIN_DB) {
    throw new AmbientConfigError("Ambient bed gain must be an attenuation");
  }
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
  /**
   * Build the bed and join it to `master`.
   *
   * Deliberately not awaited by the player: loading the worklet is asynchronous
   * and the carrier must never wait for it. A rejection here silences the bed
   * and leaves the carrier untouched.
   */
  attach(master: GainNode, anchor: AmbientAnchor, epoch: number, revision: number): Promise<void>;
  /** Silence and release the bed; the carrier keeps playing. */
  stop(): void;
  /** Release every owned node and listener. */
  dispose(): void;
}

/**
 * Create the adapter for one plan's ambient configuration.
 *
 * @throws AmbientConfigError when the configuration is not one that can be
 * honoured; the caller has then built no ambient nodes at all.
 */
export function createBedAdapter(
  context: AudioContext,
  config: AmbientPlanConfigV1,
  observe: (status: AmbientStatus) => void,
): BedAdapter {
  validateAmbientPlanConfig(config);
  let gain: GainNode | undefined;
  let node: AudioWorkletNode | undefined;
  let controller: AmbientController | undefined;
  let disposed = false;

  function release(): void {
    controller?.dispose();
    controller = undefined;
    node?.disconnect();
    node = undefined;
    gain?.disconnect();
    gain = undefined;
  }

  return {
    get attached(): boolean {
      return controller !== undefined;
    },
    async attach(
      master: GainNode,
      anchor: AmbientAnchor,
      epoch: number,
      revision: number,
    ): Promise<void> {
      if (disposed || controller) return;
      const stream = await createAmbientStream(context);
      // The player may have stopped while the worklet was loading. Building the
      // rest now would leave a bed attached to a graph nobody is using.
      if (disposed) {
        stream.disconnect();
        return;
      }
      node = stream;
      gain = context.createGain();
      gain.gain.value = 10 ** (config.gainDb / 20);
      node.connect(gain);
      gain.connect(master);
      controller = new AmbientController(context, node, observe);
      controller.start(config.source, epoch, revision, anchor);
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
