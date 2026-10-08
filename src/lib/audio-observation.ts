// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Existing-player observation source and transport coordinates

/** Read-only description of a player's current post-route output branch. */
export interface AudioObservationSource {
  /** Player-owned post-route node; observers attach and retire only their own branch. */
  readonly node: AudioNode;
  /** Transport generation; changing it invalidates previous signal history. */
  readonly epoch: number;
  /** Current content position in integer sample frames at node.context.sampleRate. */
  readonly frame: number;
  /** Whether the existing transport is currently advancing, independently of visual pause. */
  readonly playing: boolean;
}

/** Resolve the current player output without creating, starting or controlling audio. */
export type AudioObservationReader = () => AudioObservationSource | null;
