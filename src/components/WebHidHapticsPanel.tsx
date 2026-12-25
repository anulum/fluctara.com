// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chromium WebHID HD voice-coil haptics panel (DualSense & Joy-Con LRA)

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  connectDualSenseHaptics,
  isWebHidSupported,
  type DualSenseHapticSession,
  type DualSenseSafetyStopReason,
  type DualSenseTransport,
  type WebHidNavigatorLike,
} from "@/lib/haptics/dualsense-driver";
import {
  connectJoyConHaptics,
  type JoyConHapticSession,
  type JoyConSafetyStopReason,
} from "@/lib/haptics/joycon-lra-driver";
import { isTactileOutputAllowed } from "@/lib/sensory-axes";
import {
  EMPTY_TACTILE_SCREEN,
  isTactileScreenComplete,
  type TactileScreenConfirmation,
} from "@/lib/tactile-stem";

/** Live session tactile envelope fed from an active player on the page. */
export interface WebHidSessionEnvelope {
  /** True while the companion audio session is actively playing. */
  playing: boolean;
  /** Active rhythm modulation frequency in hertz. */
  rhythmHz: number;
  /** Normalised session intensity in [0, 1]. */
  intensity: number;
}

/** Props for the Chromium WebHID HD voice-coil haptics pairing panel. */
export interface WebHidHapticsPanelProps {
  /** Optional custom navigator for deterministic testing. */
  hidNavigator?: WebHidNavigatorLike;
  /** Optional live session envelope driving bounded HID tactile pulses and pause/stop safe-zero. */
  sessionEnvelope?: WebHidSessionEnvelope;
  /** Optional modulation cadence in ms when syncing to an active session envelope (default 100 ms). */
  envelopeIntervalMs?: number;
}

type ActiveController =
  | { kind: "dualsense"; session: DualSenseHapticSession }
  | { kind: "joycon"; session: JoyConHapticSession };

const SCREEN_ITEMS: ReadonlyArray<{
  key: keyof TactileScreenConfirmation;
  label: string;
}> = [
  { key: "noPacemakerOrImplant", label: "No cardiac pacemaker, ICD, neurostimulator, or electronic implant" },
  { key: "noAcuteThrombosis", label: "No acute venous thrombosis or thrombophlebitis" },
  { key: "notPregnant", label: "Not pregnant while using body-contact haptic vibration" },
  { key: "intactContactSkin", label: "Intact skin without wounds, inflammation, or rash at contact site" },
];

const SAFETY_STOP_COPY: Record<DualSenseSafetyStopReason | JoyConSafetyStopReason, string> = {
  tactile_axis_disabled:
    "Tactile output preference turned off — neutral safe-zero command transmitted.",
  visibility_hidden: "Page hidden — neutral safe-zero command transmitted.",
  focus_lost: "Window focus lost — neutral safe-zero command transmitted.",
  pagehide: "Page closing — neutral safe-zero command transmitted.",
};

/**
 * Chromium desktop WebHID pairing panel for DualSense voice-coil and Joy-Con LRA haptics.
 *
 * Enforces the four-item per-session somatic contraindication screen across the entire paired
 * lifetime (withdrawing any item immediately transmits safe-zero and disconnects), hard
 * -12 dBFS amplitude ceiling, live tactile-axis observation, focus-loss / pause / stop
 * safe-zero transmission, and optional session-envelope synchronisation.
 */
export function WebHidHapticsPanel({
  hidNavigator,
  sessionEnvelope,
  envelopeIntervalMs = 100,
}: WebHidHapticsPanelProps) {
  const supported = isWebHidSupported(hidNavigator);
  const [screenState, setScreenState] = useState<TactileScreenConfirmation>(EMPTY_TACTILE_SCREEN);
  const [transport, setTransport] = useState<DualSenseTransport>("usb");
  const [active, setActive] = useState<ActiveController | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const activeRef = useRef<ActiveController | null>(null);
  const wasPlayingRef = useRef<boolean>(false);

  const screenReady = isTactileScreenComplete(screenState);

  const stopController = useCallback(
    async (message = "Controller silenced (neutral safe-zero transmitted) and disconnected.") => {
      const current = activeRef.current;
      activeRef.current = null;
      setActive(null);
      if (current) {
        await current.session.stop();
        setStatusMessage(message);
      }
    },
    [],
  );

  const handlePauseZero = useCallback(async () => {
    const current = activeRef.current;
    if (!current) return;
    await current.session.sendSafeZero();
    setStatusMessage("Controller paused — neutral safe-zero command transmitted.");
  }, []);

  const handleSafetyStop = useCallback(
    (reason: DualSenseSafetyStopReason | JoyConSafetyStopReason) => {
      setStatusMessage(SAFETY_STOP_COPY[reason]);
    },
    [],
  );

  const handleTransportTerminated = useCallback((reason: string) => {
    activeRef.current = null;
    setActive(null);
    setErrorMessage(reason);
    setStatusMessage("Controller session terminated.");
  }, []);

  // Withdraw active controller immediately if any somatic screening check is unchecked while paired.
  useEffect(() => {
    if (!screenReady && activeRef.current) {
      void stopController(
        "Somatic safety confirmation withdrawn — neutral safe-zero transmitted and controller disconnected.",
      );
    }
  }, [screenReady, stopController]);

  // Synchronise live /vagus playback envelope with paired HID controller and zero on pause/stop.
  useEffect(() => {
    const isPlaying = Boolean(sessionEnvelope?.playing);
    const wasPlaying = wasPlayingRef.current;
    wasPlayingRef.current = isPlaying;

    const current = activeRef.current;
    if (!current) return;

    if (!isPlaying) {
      if (wasPlaying) {
        void current.session.sendSafeZero().then(() => {
          setStatusMessage("Session paused or stopped — neutral safe-zero command transmitted.");
        });
      }
      return;
    }

    if (!screenReady || !isTactileOutputAllowed(document)) {
      void current.session.sendSafeZero();
      return;
    }

    const rhythmHz = Math.max(0.05, Math.min(25, sessionEnvelope?.rhythmHz ?? 1));
    const intensity = Math.max(0, Math.min(1, sessionEnvelope?.intensity ?? 0.5));
    const startedAtMs = Date.now();

    const tick = () => {
      const liveController = activeRef.current;
      if (!liveController || !isTactileOutputAllowed(document)) return;
      const elapsedS = (Date.now() - startedAtMs) / 1000;
      const envelope = 0.5 * (1 - Math.cos(2 * Math.PI * rhythmHz * elapsedS)) * intensity;
      if (liveController.kind === "dualsense") {
        void liveController.session.sendHaptic({
          lowBandAmplitude: envelope,
          highBandAmplitude: envelope * 0.6,
        });
      } else {
        void liveController.session.sendRumble({
          lowFreqHz: 52.5,
          highFreqHz: 105,
          amplitude: envelope,
        });
      }
    };

    tick();
    const timer = window.setInterval(tick, envelopeIntervalMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [
    active,
    screenReady,
    sessionEnvelope?.playing,
    sessionEnvelope?.rhythmHz,
    sessionEnvelope?.intensity,
    envelopeIntervalMs,
  ]);

  useEffect(() => {
    return () => {
      const current = activeRef.current;
      activeRef.current = null;
      if (current) {
        void current.session.stop();
      }
    };
  }, []);

  const handlePairDualSense = useCallback(async () => {
    setErrorMessage(null);
    const res = await connectDualSenseHaptics({
      screen: screenState,
      transport,
      navigator: hidNavigator,
      onSafetyStop: handleSafetyStop,
      onTransportTerminated: handleTransportTerminated,
    });
    if (res.status === "connected") {
      const next: ActiveController = { kind: "dualsense", session: res.session };
      activeRef.current = next;
      setActive(next);
      setStatusMessage(
        `Connected ${res.session.productName} (${res.session.transport.toUpperCase()} HID motor framing).`,
      );
    } else {
      setErrorMessage(res.message);
    }
  }, [hidNavigator, screenState, transport, handleSafetyStop, handleTransportTerminated]);

  const handlePairJoyCon = useCallback(async () => {
    setErrorMessage(null);
    const res = await connectJoyConHaptics({
      screen: screenState,
      navigator: hidNavigator,
      onSafetyStop: handleSafetyStop,
      onTransportTerminated: handleTransportTerminated,
    });
    if (res.status === "connected") {
      const next: ActiveController = { kind: "joycon", session: res.session };
      activeRef.current = next;
      setActive(next);
      setStatusMessage(`Connected ${res.session.productName} (LRA 40–320 Hz).`);
    } else {
      setErrorMessage(res.message);
    }
  }, [hidNavigator, screenState, handleSafetyStop, handleTransportTerminated]);

  const handlePulseTest = useCallback(async () => {
    const current = activeRef.current;
    if (!current) return;
    if (!isTactileScreenComplete(screenState)) {
      await stopController(
        "Somatic safety confirmation incomplete — neutral safe-zero transmitted and controller disconnected.",
      );
      return;
    }
    const sent =
      current.kind === "dualsense"
        ? await current.session.sendHaptic({
            lowBandAmplitude: 0.5,
            highBandAmplitude: 0.3,
          })
        : await current.session.sendRumble({
            lowFreqHz: 52.5,
            highFreqHz: 105,
            amplitude: 0.5,
          });
    if (!activeRef.current) return;
    setStatusMessage(
      sent
        ? "Bounded haptic test frame sent (capped at -12 dBFS)."
        : "Haptic output muted (tactile axis off or page hidden).",
    );
  }, [screenState, stopController]);

  return (
    <section
      aria-label="WebHID HD voice-coil haptics"
      className="mt-6 rounded-xl border border-border bg-surface p-5"
    >
      <h3 className="text-sm font-semibold">WebHID HD Voice-Coil Haptics (DualSense &amp; Joy-Con LRA)</h3>
      <p className="mt-1 text-xs text-muted">
        Chromium desktop only. Drives HID actuator reports synced to the vagal rhythm envelope (or
        manual test pulses) under a hard -12 dBFS amplitude ceiling, with immediate neutral safe-zero
        transmission on screening withdrawal, tactile-axis disable, pause, focus loss, tab switch, or
        disconnect. Discrete USB audio channels 3/4 continuous PCM routing remains a separate
        multichannel Web Audio route.
      </p>

      {!supported ? (
        <p role="note" className="mt-3 text-xs text-muted">
          WebHID is unavailable in Safari, iOS WebKit, and Firefox. Use audio-routed tactile output
          on a discrete multichannel audio interface or secondary sink instead.
        </p>
      ) : (
        <>
          <fieldset lang="en" translate="no" className="mt-3 space-y-1.5 rounded-lg border border-border/60 p-3">
            <legend className="px-1 text-xs font-medium text-muted">
              Per-session somatic safety confirmation (required)
            </legend>
            {SCREEN_ITEMS.map((item) => (
              <label key={item.key} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={screenState[item.key]}
                  onChange={(e) =>
                    setScreenState((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                />
                <span>{item.label}</span>
              </label>
            ))}
          </fieldset>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {active ? (
              <>
                <button
                  type="button"
                  disabled={!screenReady}
                  onClick={() => void handlePulseTest()}
                  className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  Send Bounded Test Frame
                </button>
                <button
                  type="button"
                  onClick={() => void handlePauseZero()}
                  className="rounded-full border border-border px-4 py-1.5 text-xs text-foreground hover:border-accent"
                >
                  Pause / Safe-Zero
                </button>
                <button
                  type="button"
                  onClick={() => void stopController()}
                  className="rounded-full border border-border px-4 py-1.5 text-xs text-muted hover:text-foreground"
                >
                  Stop &amp; Disconnect Controller
                </button>
              </>
            ) : (
              <>
                <label className="flex items-center gap-1.5 text-xs text-muted">
                  DualSense transport:
                  <select
                    aria-label="DualSense transport"
                    value={transport}
                    onChange={(e) => setTransport(e.target.value as DualSenseTransport)}
                    className="rounded border border-border bg-background px-2 py-1 text-xs text-foreground"
                  >
                    <option value="usb">USB (HID 0x02, 63-byte report)</option>
                    <option value="bluetooth">Bluetooth (HID 0x31, 78-byte report + CRC-32)</option>
                  </select>
                </label>
                <button
                  type="button"
                  disabled={!screenReady}
                  onClick={() => void handlePairDualSense()}
                  className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  Pair DualSense
                </button>
                <button
                  type="button"
                  disabled={!screenReady}
                  onClick={() => void handlePairJoyCon()}
                  className="rounded-full border border-accent px-4 py-1.5 text-xs font-medium text-accent disabled:opacity-50"
                >
                  Pair Joy-Con LRA
                </button>
              </>
            )}
          </div>
        </>
      )}

      {statusMessage && (
        <p role="status" className="mt-3 text-xs text-muted">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="mt-3 text-xs text-red-400">
          {errorMessage}
        </p>
      )}
    </section>
  );
}
