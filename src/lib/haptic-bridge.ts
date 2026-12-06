// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Optional vibration cues for the breath pacer
import type { BreathPhaseKind } from "./breath-phases";
import { currentSafetyHapticScale } from "./safety-actuator";
import { governChannelWithConcurrentLoad } from "./sensory-load-governor";

/** Navigator surface of the Vibration API; `vibrate` is absent where a browser cannot vibrate. */
export interface VibratingNavigator {
  /** Vibrate for a pattern of on/off durations in milliseconds; `0` silences a vibration in progress. */
  vibrate?: (pattern: number | number[]) => boolean;
}

/** Pulse lengths in milliseconds: one pulse marks breathing in, two mark breathing out. */
const CUES: Readonly<Record<BreathPhaseKind, readonly number[] | null>> = {
  inhale: [60],
  hold: null,
  exhale: [40, 80, 40],
};

/** Return the vibration pattern that marks the start of a phase, or `null` for a hold, which stays still. */
export function breathCue(kind: BreathPhaseKind): readonly number[] | null {
  return CUES[kind];
}

/** Whether this browser can vibrate. */
export function canVibrate(nav: VibratingNavigator): boolean {
  return typeof nav.vibrate === "function";
}

/**
 * Send the cue for a phase that has just begun; returns whether a cue went out.
 *
 * Nothing is sent for a hold, on a hidden page or while haptic cues are switched off, so the
 * cue never reaches a listener who did not ask for it or cannot see the pacer it follows.
 * Reduced motion does not silence it: that preference governs visual motion only.
 */
export function sendBreathCue(nav: VibratingNavigator, kind: BreathPhaseKind, visible: boolean, hapticCuesAllowed: boolean): boolean {
  const cue = breathCue(kind);
  const safetyScale = currentSafetyHapticScale();
  if (!cue || !visible || !hapticCuesAllowed || !nav.vibrate || !(safetyScale > 0)) return false;
  const governed = governChannelWithConcurrentLoad("haptic", 1);
  if (governed.hapticLoad <= 0) return false;
  const scaled = cue.map((ms, idx) => {
    if (idx % 2 !== 0) return ms;
    const duration = Math.round(ms * governed.hapticLoad * safetyScale);
    return safetyScale === 1 ? Math.max(10, duration) : duration;
  });
  if (scaled.every((ms, idx) => idx % 2 === 1 || ms <= 0)) return false;
  return nav.vibrate(scaled);
}

/** Silence a vibration in progress; a browser without vibration is left unchanged. */
export function stopVibration(nav: VibratingNavigator): void {
  nav.vibrate?.(0);
}

export {
  buildDualSenseHapticReport,
  buildDualSenseStopReport,
  computeDualSenseBluetoothCrc32,
  connectDualSenseHaptics,
  isWebHidSupported,
  verifyDualSenseBluetoothPayload,
  type DualSenseConnectResult,
  type DualSenseHapticCommand,
  type DualSenseHapticSession,
  type DualSenseSafetyStopReason,
  type DualSenseTransport,
} from "./haptics/dualsense-driver";

export {
  buildJoyConEnableVibrationReport,
  buildJoyConRumbleReport,
  buildJoyConStopReport,
  connectJoyConHaptics,
  decodeJoyConLraQuad,
  encodeJoyConLraQuad,
  type JoyConConnectResult,
  type JoyConHapticSession,
  type JoyConSafetyStopReason,
  type JoyConLraCommand,
} from "./haptics/joycon-lra-driver";
