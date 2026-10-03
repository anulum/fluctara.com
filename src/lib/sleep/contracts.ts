// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported sleep journal contracts

/** Accepted caller stage labels; these do not establish detected sleep. */
export const STAGES = ["awake", "n1", "n2", "n3", "rem"] as const;
/** Existing journal intents, without a claim of benefit or emitted output. */
export const INTENTS = ["lucid_induction", "dream_recall", "nightmare_relief", "creative_incubation"] as const;
/** Caller self-descriptions, independent of a validated questionnaire. */
export const CHRONOTYPES = ["early", "morning", "intermediate", "late", "evening"] as const;
/** One supported reported stage. */
export type Stage = typeof STAGES[number];
/** One retained journal-intent identifier. */
export type Intent = typeof INTENTS[number];
/** Provenance of an entire retained document. */
export type Source = "user_report" | "legacy_unknown";
/** A bounded event, retaining unknown historical source fields. */
export interface StageReport extends Record<string, unknown> {
  /** Caller label, without sensor detection. */ stage: Stage;
  /** Minutes supplied for this event, from zero through1440. */ duration_min: number;
  /** Recording timestamp supplied by the backend. */ at: string;
  /** Event source; absent on historical unlabelled events. */ measurement_source?: Source;
}
/** Complete admitted reported-stage document; old fields remain in private export. */
export interface SleepRecord extends Record<string, unknown> {
  /** Opaque account-owned record identifier. */ session_id: string;
  /** Backend recording timestamp, not detected sleep onset. */ started_at: string;
  /** Stable completion timestamp or null for an open document. */ ended_at: string | null;
  /** Caller-chosen target label. */ target_stage: Stage;
  /** Most recently supplied label. */ current_stage: Stage;
  /** Ordered reported events, at most1024. */ stages_history: StageReport[];
  /** Sum of supplied N3 minutes, without detected deep sleep. */ total_deep_min: number;
  /** Sum of supplied REM minutes, without detected REM. */ total_rem_min: number;
  /** No validated quality measurement exists in this contract. */ sleep_score: null;
  /** Record source remains unknown for unlabelled historical data. */ measurement_source: Source;
}
/** Journal narrative and explicit intent; no cue transport or detected REM exists. */
export interface DreamRecord extends Record<string, unknown> {
  /** Opaque account-owned document identifier. */ session_id: string;
  /** Existing declared journal intent. */ protocol: Intent;
  /** Recording timestamp, without dream onset inference. */ started_at: string;
  /** Stable completion timestamp, or null while editable. */ ended_at: string | null;
  /** Stored unvalidated tone choice in Hz. */ target_frequency: number;
  /** Tone origin, never device measurement. */ frequency_source: "editorial_catalogue" | "legacy_unknown";
  /** No sleep-stage detector is attached. */ rem_detected: null;
  /** Actual emitted count remains zero. */ lucidity_cues_sent: 0;
  /** Recorded intentions; at most1024 and not an emitted count. */ cue_requests: number;
  /** This recording API has no output transport. */ output_emitted: false;
  /** Saved narrative, bounded to8000Unicode code points. */ dream_report: string;
  /** Record source independent of an optional new narrative. */ measurement_source: Source;
}
/** Caller-declared civil clocks and self-description, without physiological estimates. */
export interface ClockInput {
  /** Supported caller self-description. */ chronotype: typeof CHRONOTYPES[number];
  /** Civil clock HH:MM for a preferred wake time. */ wake_time: string;
  /** Different civil HH:MM preference for sleep. */ sleep_time: string;
}
/** Stored caller profile; unknown historical fields remain preserved by its backend owner. */
export interface ClockProfile extends ClockInput, Record<string, unknown> {
  /** Actual authenticated owner ID. */ user_id: string;
  /** Provenance of the supplied preferences. */ measurement_source: Source;
  /** No qualified nap measurement exists. */ optimal_nap_window: null;
  /** No measured hormone estimate exists. */ melatonin_onset_est: null;
  /** No measured light exposure exists. */ light_exposure_min: null;
}
/** Transparent result from one deliberately selected civil-clock hour. */
export interface ClockSuggestion extends Record<string, unknown> {
  /** Editorial segment name, without measured physiological phase. */ phase: string;
  /** Requested civil hour, including zero for midnight. */ hour: number;
  /** Supplied unvalidated tone choice in Hz. */ frequency: number;
  /** No executable protocol is inferred from the clock rule. */ protocol: null;
  /** Actual server explanation of the editorial rule. */ description: string;
  /** Tone provenance is editorial. */ frequency_source: "editorial_catalogue";
  /** Supported server clock rule. */ rule_id: "reported_clock_segments_v1";
  /** Exact wake preference used by this rule. */ wake_time: string;
  /** Exact sleep preference used by this rule. */ sleep_time: string;
  /** Circular minutes since the supplied wake preference. */ elapsed_since_wake_min: number;
  /** Declared interval to sleep in minutes. */ declared_awake_span_min: number;
  /** Saved source or clearly unsaved temporary editorial defaults. */ profile_source: Source | "editorial_default";
}
/** Actual recording receipt that explicitly reports no delivery. */
export interface CueReceipt {
  /** The clicked owner document. */ session_id: string;
  /** Current committed intention count. */ cue_requests: number;
  /** The transport emits zero signals. */ cues_sent: 0;
  /** Recording never drives output. */ output_emitted: false;
  /** Historical declared tone choice, in Hz. */ frequency: number;
  /** Its retained source. */ frequency_source: "editorial_catalogue" | "legacy_unknown";
  /** Confirmed recording, not a delivery receipt. */ status: "intent_recorded";
  /** Actual absence-of-transport explanation. */ reason: string;
}
/** Admitted catalogue ranges in Hz; no physiological measurement is implied. */
export type Catalogue = Record<Stage, {
  /** Lower editorial catalogue bound in Hz. */
  low_hz: number;
  /** Upper editorial catalogue bound in Hz. */
  high_hz: number;
}>;
/** Latest admitted owner data, with explicitly bounded record lists. */
export interface Overview {
  /** Newest at most100 reported-stage documents. */ sleep: SleepRecord[];
  /** Newest at most100 journal documents. */ dreams: DreamRecord[];
  /** Null indicates no saved clock preferences. */ profile: ClockProfile | null;
  /** Actual source-labelled declared tone catalogue. */ catalogue: Catalogue;
}
