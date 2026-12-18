// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tactile stem controller: the handle and status every running stem exposes
//
// Both routes, the secondary output device and the discrete multichannel graph, return
// the same controller: a status snapshot (routing mode, level, mute reason, effective band,
// dose report) and the calls that set the level, safety scale, dose taper, transducer
// profile and rhythm, and stop the stem.

import type { TactileRhythmInput } from "./stem-spec";
import type { TactileTransducerProfileId } from "./transducer-profiles";
import type { TactileDoseReport } from "./vibration-dose";

/** Reason a running tactile stem is currently muted to `0` linear gain. */
export type TactileMuteReason = "tactile_off" | "page_hidden" | "no_rhythm" | null;

/** Observable runtime snapshot emitted by {@link TactileStemController}. */
export interface TactileStemStatus {
  /** True while the secondary `AudioContext` is active and routed to `sinkId`. */
  readonly active: boolean;
  /** Bound output `sinkId`, or `null` when stopped. */
  readonly sinkId: string | null;
  /** Listener-chosen relative level in `[0, 1]` (scaled beneath `-12 dBFS`). */
  readonly level: number;
  /** Current linear gain target in `[0, TACTILE_CEILING_GAIN]`. */
  readonly targetGainLinear: number;
  /** Reason output is muted to `0`, or `null` when unmuted. */
  readonly muteReason: TactileMuteReason;
  /** Active stem derivation summary, or `null` when silent. */
  readonly summary: string | null;
  /** Active tactile transport mode (`"secondary-sink"` or `"discrete-multichannel"`). */
  readonly routingMode?: TactileRoutingMode;
  /** Active calibrated transducer profile identifier. */
  readonly profileId?: TactileTransducerProfileId;
  /** Current physiological-safety supervisor scale factor in `[0, 1]`. */
  readonly safetyScale?: number;
  /** Gain the vibration-dose limiter applies in `[0, 1]`: the lower of its cap and its dose taper. */
  readonly doseTaperGain?: number;
  /** The limiter's last dose report, or `null` before its first. */
  readonly dose?: TactileDoseReport | null;
  /** Effective lower crossover cutoff in hertz (`>= 25 Hz`). */
  readonly effectiveMinHz?: number;
  /** Effective upper LR4 crossover cutoff in hertz (`<= 80 Hz`). */
  readonly effectiveMaxHz?: number;
}

/** Tactile output routing transport mode. */
export type TactileRoutingMode = "secondary-sink" | "discrete-multichannel";

/** Handle controlling a running secondary-context `25–80 Hz` tactile stem. */
export interface TactileStemController {
  /** Read the current status snapshot. */
  status(): TactileStemStatus;
  /** Update the listener's relative level in `[0, 1]` (`1.0` maps to `-12 dBFS`). */
  setLevel(level: number): void;
  /**
   * Update the single physiological-safety supervisor scale point in `[0, 1]`.
   *
   * Strictly scales tactile output downward through the single pre-limiter gain
   * stage; `0` (stop) silences output and never adds vibration. Non-finite inputs
   * fail closed to `0`.
   */
  setSafetyScale(scale: number): void;
  /**
   * Cap the vibration-dose limiter's gain in `[0, 1]`. The limiter's own dose taper still applies
   * and never rises, so the cap can only lower output further.
   */
  setDoseTaperGain(taper: number): void;
  /**
   * Switch the active transducer calibration profile within `[25, 80] Hz`. Unknown IDs throw, and
   * so does a profile that counts vibration dose differently: restart the stem to switch to it.
   */
  setProfile(profileId: TactileTransducerProfileId): void;
  /** Update the session rhythm driving the tactile stem without reopening the sink. */
  setRhythm(rhythm: TactileRhythmInput): void;
  /** Ramp output to `0` over `12 ms` and close the secondary `AudioContext`. */
  stop(): Promise<void>;
}
