// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Permission-prompted browser Web MIDI 1.0 control panel wired to compiled session bounds
"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { PersonalConstraintResult } from "@/lib/api";
import {
  setSharedAudioVolume,
  type SharedAudioSlotId,
} from "@/lib/shared-audio-player";
import {
  connectWebMidiController,
  isWebMidiSupported,
  narrowMidiBoundsFromCompiledSession,
  type DecodedMidiEvent,
  type MidiNavigatorLike,
  type MidiParameterDecision,
  type MidiPortLike,
  type MidiSafetyBounds,
  type WebMidiSession,
} from "@/lib/interop/webmidi-controller";

const noSubscribe = () => () => {};

function applySharedSlotGain(gain: number, slotId: SharedAudioSlotId): void {
  setSharedAudioVolume(slotId, gain);
}

/** Properties of {@link MidiInteropPanel}. */
export interface MidiInteropPanelProps {
  /** Active account's compiled PersonalConstraintResult narrowing allowed MIDI bounds. */
  readonly compiledSession?: PersonalConstraintResult | null;
  /** Currently bound shared playback slot receiving safety-verified `master_gain` commands. */
  readonly activeAudioSlot?: SharedAudioSlotId | null;
  /** Optional active playback level ceiling in `[0, 1]` narrowing `master_gain.max`. */
  readonly activeAudioLevelCeiling?: number | null;
  /** Optional explicit override bounds (still narrowed by `compiledSession` when present). */
  readonly safetyBounds?: Readonly<MidiSafetyBounds>;
  /** Optional callback receiving safety-verified inbound MIDI control/MPE events. */
  readonly onMidiEvent?: (event: DecodedMidiEvent) => void;
  /** Optional playback-gain actuator override (defaults to `setSharedAudioVolume`). */
  readonly onApplyPlaybackGain?: (gain: number, slotId: SharedAudioSlotId) => void;
  /** Optional injectable navigator surface for deterministic tests. */
  readonly midiNavigator?: MidiNavigatorLike;
}

/**
 * Browser Web MIDI 1.0 interoperability panel supporting per-port 14-bit CC, strict NRPN/RPN
 * isolation, and MPE modulation wired through the active compiled Personal Constraint Compiler
 * envelope and live shared playback gain ownership.
 */
export function MidiInteropPanel({
  compiledSession = null,
  activeAudioSlot = null,
  activeAudioLevelCeiling = null,
  safetyBounds,
  onMidiEvent,
  onApplyPlaybackGain = applySharedSlotGain,
  midiNavigator,
}: MidiInteropPanelProps) {
  const supported = useSyncExternalStore(
    noSubscribe,
    () => isWebMidiSupported(midiNavigator),
    () => false,
  );
  const envelope = useMemo(
    () =>
      narrowMidiBoundsFromCompiledSession(
        compiledSession,
        activeAudioLevelCeiling,
        safetyBounds,
      ),
    [compiledSession, activeAudioLevelCeiling, safetyBounds],
  );

  const [status, setStatus] = useState<
    "idle" | "connecting" | "connected" | "permission_denied" | "unsupported"
  >("idle");
  const [notice, setNotice] = useState<string | null>(null);
  const [safetyRefusal, setSafetyRefusal] = useState<string | null>(null);
  const [inputs, setInputs] = useState<readonly MidiPortLike[]>([]);
  const [outputs, setOutputs] = useState<readonly MidiPortLike[]>([]);
  const [lastEventSummary, setLastEventSummary] = useState<string | null>(null);
  const [appliedControlSummary, setAppliedControlSummary] = useState<string | null>(null);
  const [dawEchoEnabled, setDawEchoEnabled] = useState(false);

  const mountedRef = useRef(true);
  const connectEpochRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const sessionRef = useRef<WebMidiSession | null>(null);
  const boundsRef = useRef<Readonly<MidiSafetyBounds>>(envelope.bounds);
  const activeSlotRef = useRef<SharedAudioSlotId | null>(activeAudioSlot);
  const applyGainRef = useRef(onApplyPlaybackGain);
  const onMidiEventRef = useRef(onMidiEvent);
  const dawEchoRef = useRef(dawEchoEnabled);

  useEffect(() => {
    boundsRef.current = envelope.bounds;
  }, [envelope.bounds]);

  useEffect(() => {
    activeSlotRef.current = activeAudioSlot;
    applyGainRef.current = onApplyPlaybackGain;
    onMidiEventRef.current = onMidiEvent;
    dawEchoRef.current = dawEchoEnabled;
  }, [activeAudioSlot, onApplyPlaybackGain, onMidiEvent, dawEchoEnabled]);

  const teardownSession = useCallback(() => {
    connectEpochRef.current += 1;
    const pending = abortControllerRef.current;
    abortControllerRef.current = null;
    if (pending) {
      pending.abort();
    }
    sessionRef.current?.disconnect();
    sessionRef.current = null;
    if (mountedRef.current) {
      setInputs([]);
      setOutputs([]);
      setStatus("idle");
      setAppliedControlSummary(null);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      teardownSession();
    };
  }, [teardownSession]);

  const handleConnect = async () => {
    teardownSession();
    if (!mountedRef.current) return;

    const epoch = ++connectEpochRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setNotice(null);
    setSafetyRefusal(null);
    setStatus("connecting");

    const result = await connectWebMidiController({
      navigator: midiNavigator,
      signal: controller.signal,
      getSafetyBounds: () => boundsRef.current,
      onPortsChanged: (ins, outs) => {
        if (!mountedRef.current || connectEpochRef.current !== epoch) return;
        setInputs(ins);
        setOutputs(outs);
      },
      onSafetyRefusal: (decision: MidiParameterDecision) => {
        if (!mountedRef.current || connectEpochRef.current !== epoch) return;
        setSafetyRefusal(decision.refusalReason);
      },
      onEvent: (event: DecodedMidiEvent) => {
        if (!mountedRef.current || connectEpochRef.current !== epoch) return;
        if (event.kind === "mpe") {
          setLastEventSummary(
            `MPE ch ${event.voice.channel + 1} · ${event.voice.kind} = ${event.voice.value.toFixed(3)}`,
          );
        } else if (event.decision) {
          setLastEventSummary(
            `${event.kind.toUpperCase()} ${event.decision.parameter} = ${event.decision.safeValue.toFixed(3)}`,
          );
          if (event.decision.accepted) {
            if (event.decision.parameter === "master_gain" && activeSlotRef.current) {
              applyGainRef.current(event.decision.safeValue, activeSlotRef.current);
              setAppliedControlSummary(
                `Applied master_gain = ${event.decision.safeValue.toFixed(3)} to ${activeSlotRef.current}`,
              );
            }
            if (dawEchoRef.current && sessionRef.current) {
              try {
                const sent = sessionRef.current.sendParameter14Bit(
                  event.decision.parameter,
                  event.decision.safeValue,
                  { useNrpn: event.kind === "nrpn" },
                );
                if (sent > 0) {
                  setAppliedControlSummary(
                    `Mirrored ${event.decision.parameter} = ${event.decision.safeValue.toFixed(3)} to ${sent} MIDI output(s)`,
                  );
                }
              } catch {
                // Skip outbound echo if active narrowed interval has no representable 14-bit code.
              }
            }
          }
        } else {
          setLastEventSummary(`${event.kind.toUpperCase()} raw14 = ${event.value14}`);
        }
        onMidiEventRef.current?.(event);
      },
    });

    if (!mountedRef.current || connectEpochRef.current !== epoch || controller.signal.aborted) {
      if (result.status === "connected") {
        result.session.disconnect();
      }
      return;
    }

    if (result.status === "connected") {
      sessionRef.current = result.session;
      setInputs(result.session.listInputs());
      setOutputs(result.session.listOutputs());
      setStatus("connected");
    } else if (result.status === "aborted") {
      setStatus("idle");
    } else {
      abortControllerRef.current = null;
      setStatus(result.status);
      setNotice(result.message);
    }
  };

  return (
    <section
      className="mt-8 rounded-xl border border-border bg-surface p-5 text-sm"
      aria-label="Web MIDI 1.0 interoperability"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">
          Web MIDI 1.0 controller &amp; DAW telemetry (14-bit CC / NRPN / MPE)
        </h3>
        <span data-testid="midi-envelope-source" className="font-mono text-xs text-muted">
          {envelope.source === "compiled_session" && envelope.constraintSha256
            ? `Compiled constraint ${envelope.constraintSha256.slice(0, 8)} · gain ≤ ${envelope.bounds.master_gain.max.toFixed(2)} · strobe ≤ ${envelope.bounds.visual_strobe_hz.max.toFixed(1)} Hz`
            : `Conservative defaults · gain ≤ ${envelope.bounds.master_gain.max.toFixed(2)} · strobe ≤ ${envelope.bounds.visual_strobe_hz.max.toFixed(1)} Hz`}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">
        Connect MIDI hardware controllers or virtual DAW buses using per-port 14-bit CC, strict
        NRPN/RPN isolation, and MPE per-voice modulation. Every command is checked against the
        active compiled session limits and ITU-R BT.1702-3 photosafety boundary before affecting
        playback.
      </p>

      {!supported && (
        <p
          role="note"
          className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
        >
          Web MIDI 1.0 is not available in this browser (Safari and iOS WebKit do not expose Web
          MIDI). Use Chromium desktop/Android for browser MIDI, or the native desktop bridge for
          OS MIDI 2.0 UMP, Ableton Link, and LAN OSC.
        </p>
      )}

      {notice && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
        >
          {notice}
        </p>
      )}

      {safetyRefusal && (
        <p
          role="alert"
          data-testid="midi-safety-refusal"
          className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400"
        >
          Safety guard refused unsafe MIDI command: {safetyRefusal}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {status === "connected" ? (
          <button
            type="button"
            onClick={teardownSession}
            className="min-h-11 rounded-full border border-border px-4 text-xs font-medium text-foreground hover:border-accent"
          >
            Disconnect Web MIDI
          </button>
        ) : status === "connecting" ? (
          <button
            type="button"
            onClick={teardownSession}
            className="min-h-11 rounded-full border border-border px-4 text-xs font-medium text-foreground hover:border-accent"
          >
            Cancel MIDI Request
          </button>
        ) : (
          <button
            type="button"
            disabled={!supported}
            onClick={() => void handleConnect()}
            className="min-h-11 rounded-full border border-border px-4 text-xs font-medium text-foreground hover:border-accent disabled:opacity-40"
          >
            Connect Web MIDI
          </button>
        )}
        {status === "connected" && (
          <span className="font-mono text-xs text-muted">
            {inputs.length} input(s) · {outputs.length} output(s)
            {activeAudioSlot ? ` · playback target: ${activeAudioSlot}` : " · no active playback slot"}
          </span>
        )}
      </div>

      {status === "connected" && outputs.length > 0 && (
        <label className="mt-3 flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={dawEchoEnabled}
            onChange={(event) => setDawEchoEnabled(event.target.checked)}
            className="h-4 w-4 accent-accent"
          />
          Mirror verified commands to connected MIDI outputs (14-bit representable bounds)
        </label>
      )}

      {lastEventSummary && (
        <p role="status" className="mt-3 font-mono text-xs text-muted">
          Last verified MIDI event: {lastEventSummary}
        </p>
      )}

      {appliedControlSummary && (
        <p
          role="status"
          data-testid="midi-applied-control"
          className="mt-1 font-mono text-xs text-accent"
        >
          {appliedControlSummary}
        </p>
      )}
    </section>
  );
}
