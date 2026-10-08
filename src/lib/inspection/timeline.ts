// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authored frame parameters beside native configuration
import { SceneValidationError } from "../session-plans";
import { inspectStudioTimeline, parseStudioTimeline, StudioTimelineRefusal, type StudioTimelineContent } from "../studio-timeline";
import { signalVoices, type PlaybackSignalSnapshot } from "./signal";

/** An authored/compiler-evaluated value and the separately observed native configuration. */
export interface TimelineParameterRow {
  /** The parameter label used in the accessible comparison table. */
  readonly name: string;
  /** Display unit, including dimensionless gains and categorical noise colours. */
  readonly unit: string;
  /** The authoritative parameter bounds rendered beside the requested value. */
  readonly bounds: string;
  /** Value evaluated by the existing compiler at the selected authored frame. */
  readonly requested: number | string;
  /** Separately observed native configuration; null never implies the requested value was emitted. */
  readonly current: number | string | null;
  /** Observed context/node/worklet identity, or the explicit missing-source explanation. */
  readonly source: string;
  /** Scene and volume-lane relationship that owns this parameter. */
  readonly parent: string;
  /** Why native configuration is unavailable; null when a current value is present. */
  readonly unavailableReason: string | null;
}

/** A selected authored frame, with an explicit refusal when its document/frame is invalid. */
export interface TimelineParameterInspection {
  /** Selected scene identity, or null when document/frame validation refuses inspection. */
  readonly sceneId: string | null;
  /** Selected scene's authored label, or null on refusal. */
  readonly sceneLabel: string | null;
  /** Selected sample-frame offset within the scene, or null on refusal. */
  readonly sceneFrame: number | null;
  /** Requested/current comparisons; empty when the selection is refused. */
  readonly rows: readonly TimelineParameterRow[];
  /** Validation refusal shown to the user, or null for a valid authored selection. */
  readonly refusal: string | null;
  /** Observed source scheduling state, or unavailable when no matching native voice exists. */
  readonly nativeSourceState: string;
}

/** Inspect the existing compiler and native receipts; never simulate a second renderer. */
export function timelineParameters(content: StudioTimelineContent, selectedFrame: number | null, playback: PlaybackSignalSnapshot | null, projectId: string | null): TimelineParameterInspection {
  try {
    if (selectedFrame === null) throw new StudioTimelineRefusal("Select a whole frame inside the timeline.");
    const valid = parseStudioTimeline(content), requested = inspectStudioTimeline(valid, selectedFrame);
    const sameProject = playback !== null && projectId === playback.revision.project_id;
    const voice = sameProject ? signalVoices(playback.graph, requested.scene.id)[0] : undefined;
    const config = voice?.generator?.configuration;
    const body = requested.scene.body;
    const source = voice?.generator ? `${playback!.graph.contextId}/${voice.generator.id} · ${voice.generator.source}` : "No native source on this graph page";
    const parent = `scene:${requested.scene.id} · volume automation`;
    const rows: TimelineParameterRow[] = [];
    /** Keep unavailable native readings explicit beside values from the authoritative compiler. */
    const add = (name: string, unit: string, bounds: string, value: number | string, current: number | string | null, reason = "Native configuration unavailable; no delivered measurement.") => {
      rows.push({ name, unit, bounds, requested: value, current, source, parent, unavailableReason: current === null ? reason : null });
    };
    /** Read one scalar actually passed to this native source; absent/other kinds remain unavailable. */
    const native = (key: string): number | string | null => {
      const value = config?.[key];
      return typeof value === "number" || typeof value === "string" ? value : null;
    };
    if (body.type === "binaural") {
      add("Left carrier", "Hz", "20–20000", body.carrier_hz, native("leftHz"));
      const left = native("leftHz"), right = native("rightHz");
      add("Right-minus-left beat", "Hz", "0.1–100", body.beat_hz, typeof left === "number" && typeof right === "number" ? right - left : null);
    } else if (body.type === "isochronic") {
      add("Carrier", "Hz", "20–20000", body.carrier_hz, native("leftHz"));
      add("Pulse", "Hz", "0.1–100", body.pulse_hz, native("pulseHz"));
      add("Duty", "1", "0 < duty < 1", body.duty_cycle, native("dutyCycle"));
    } else if (body.type === "solfeggio") {
      add("Left frequency", "Hz", "20–2000", body.frequency_hz, native("leftHz"));
    } else add("Noise colour", "category", "white / pink / brown", body.color, native("color"));
    add("Source amplitude", "1", "0 < amplitude ≤ 1", body.amplitude, native("amplitude"));
    add("Automation gain", "1", "0–1", requested.gain, voice?.automation?.gain ?? null);
    const master = sameProject ? playback.graph.nodes.find(node => node.role === "mix-master" && node.activePath) : undefined;
    add("Master gain", "1", "0–1", valid.master_volume, master?.gain ?? null);
    if (requested.phase) {
      add("Left phase at authored frame (first cycle)", "rad", "0 ≤ phase < 2π", requested.phase.leftRad, null, "Current emitted phase is not reported by the worklet.");
      add("Right phase at authored frame (first cycle)", "rad", "0 ≤ phase < 2π", requested.phase.rightRad, null, "Current emitted phase is not reported by the worklet.");
      add("Pulse phase at authored frame (first cycle)", "rad", "0 ≤ phase < 2π", requested.phase.pulseRad, null, "Current emitted phase is not reported by the worklet.");
    }
    return { sceneId: requested.scene.id, sceneLabel: requested.scene.label, sceneFrame: requested.sceneFrame,
      rows, refusal: null, nativeSourceState: voice?.state ?? "unavailable" };
  } catch (failure) {
    return { sceneId: null, sceneLabel: null, sceneFrame: null, rows: [],
      refusal: failure instanceof StudioTimelineRefusal || failure instanceof SceneValidationError ? failure.message : "The selected timeline cannot be inspected.",
      nativeSourceState: "unavailable" };
  }
}
