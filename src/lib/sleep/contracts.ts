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
/** Supported sleep-audio session synthesisers rendered by the backend. */
export const SLEEP_AUDIO_MODES = ["sleep_induction", "rem_enhancement", "wbtb", "power_nap", "core_sleep", "reality_check"] as const;
/** Deterministic audible daytime/overnight Targeted Memory Reactivation cue presets. */
export const TMR_CUES = ["soft_chime_c4", "warm_fifth_g3", "rain_drop_a4", "harmonic_bell_e4"] as const;
/** Supported TMR replay modes; closed-loop EEG gating is the default, open-loop is off by default. */
export const TMR_MODES = ["gated_eeg", "open_loop"] as const;

/** One supported reported stage. */
export type Stage = typeof STAGES[number];
/** One retained journal-intent identifier. */
export type Intent = typeof INTENTS[number];
/** One supported sleep-audio synthesis mode. */
export type SleepAudioMode = typeof SLEEP_AUDIO_MODES[number];
/** One supported deterministic TMR cue identifier. */
export type TmrCueId = typeof TMR_CUES[number];
/** One supported TMR overnight replay mode. */
export type TmrMode = typeof TMR_MODES[number];
/** Provenance of an entire retained document. */
export type Source = "user_report" | "legacy_unknown";
/** A bounded event, retaining unknown historical source fields. */
export interface StageReport extends Record<string, unknown> {
  /** Caller label, without sensor detection. */ stage: Stage;
  /** Minutes supplied for this event, from zero through 1440. */ duration_min: number;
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
  /** Ordered reported events, at most 1024. */ stages_history: StageReport[];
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
  /** Recorded intentions; at most 1024 and not an emitted count. */ cue_requests: number;
  /** This recording API has no output transport. */ output_emitted: false;
  /** Saved narrative, bounded to 8000 Unicode code points. */ dream_report: string;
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
  /** Whether the owner can read and record personal reports. */ reportsAllowed: boolean;
  /** Newest at most 100 reported-stage documents. */ sleep: SleepRecord[];
  /** Newest at most 100 journal documents. */ dreams: DreamRecord[];
  /** Null indicates no saved clock preferences. */ profile: ClockProfile | null;
  /** Actual source-labelled declared tone catalogue. */ catalogue: Catalogue;
}
/** Deterministic TMR acoustic cue preset specification. */
export interface TmrCueSpec {
  /** Stable cue identifier. */ cue_id: TmrCueId;
  /** Human-readable preset title. */ label: string;
  /** Fundamental carrier frequency in Hz. */ fundamental_hz: number;
  /** Overtone carrier frequency in Hz. */ overtone_hz: number;
  /** Acoustic profile summary. */ description: string;
}
/** Fail-closed acoustic amplitude and cosine-ramp limits for a TMR cue. */
export interface TmrSafetyBounds {
  /** Declared or measured sleep-bed level in dBFS. */ bed_dbfs: number;
  /** Relative cue ceiling in dB (<= -12 dB). */ relative_db: number;
  /** Absolute cue ceiling in dBFS (<= -24 dBFS). */ absolute_dbfs: number;
  /** Binding effective peak level in dBFS. */ effective_peak_dbfs: number;
  /** Half-cosine onset/offset ramp length in ms (>= 500 ms). */ ramp_ms: number;
  /** Total cue duration in ms (1000..6000 ms). */ duration_ms: number;
}
/** Sealed-at-rest morning recall log appended to a 24-hour TMR plan. */
export interface TmrRecallLog {
  /** Opaque log identifier. */ log_id: string;
  /** UTC timestamp when the recall log was recorded. */ logged_at: string;
  /** Bounded morning recall notes (<= 8000 Unicode chars). */ recall_notes: string;
  /** Self-reported recall confidence (1..5). */ confidence_rating: number;
  /** Whether sleep disturbance occurred overnight. */ sleep_disrupted: boolean;
}
/** Sealed-at-rest 24-hour Targeted Memory Reactivation plan. */
export interface TmrPlanRecord {
  /** Opaque account-owned plan identifier. */ plan_id: string;
  /** UTC creation timestamp. */ created_at: string;
  /** Paired daytime/overnight acoustic cue preset. */ cue_id: TmrCueId;
  /** Caller-declared daytime study/skill topic. */ learning_label: string;
  /** Replay mode (`gated_eeg` default; `open_loop` requires opt-in + warning ack). */ mode: TmrMode;
  /** Explicit open-loop opt-in status. */ open_loop_opt_in: boolean;
  /** Explicit sleep-disturbance warning acknowledgement status. */ open_loop_warning_acknowledged: boolean;
  /** Acoustic safety caps stored with this plan. */ safety_bounds: TmrSafetyBounds;
  /** Sealed morning recall logs. */ recall_logs: TmrRecallLog[];
  /** Canonical evidence tier (`contested_research`). */ evidence_class: "contested_research";
  /** Sleep-disturbance warning when mode is `open_loop`. */ open_loop_warning: string | null;
  /** Peer-reviewed laboratory literature references. */ citations: string[];
  /** Explicit non-clinical scope boundary statement. */ non_clinical_boundary: string;
}
/** Server TMR overview including plans, cue catalogue, safety ceilings, and warning copy. */
export interface TmrOverview {
  /** Newest at most 100 caller TMR plans. */ plans: TmrPlanRecord[];
  /** Deterministic audible TMR cue catalogue. */ cues: TmrCueSpec[];
  /** Canonical evidence class (`contested_research`). */ evidence_class: "contested_research";
  /** Explicit open-loop sleep-disturbance warning text. */ open_loop_warning: string;
  /** Peer-reviewed laboratory literature references. */ citations: string[];
  /** Explicit non-clinical scope boundary statement. */ non_clinical_boundary: string;
  /** Immutable acoustic safety ceilings enforced server-side. */ safety_bounds: {
    /** Maximum relative cue level in dB (<= -12). */ max_relative_db: number;
    /** Maximum absolute cue level in dBFS (<= -24). */ max_absolute_dbfs: number;
    /** Minimum cosine ramp duration in ms (>= 500). */ min_ramp_ms: number;
  };
}
/** Causal sleep-gate admission or micro-arousal veto result for a gated TMR plan. */
export interface TmrGateDecision {
  /** Evaluated owner TMR plan identifier. */ plan_id: string;
  /** Monotonic server evaluation sequence number for the stateful plan gate. */ gate_seq?: number;
  /** True only when sustained N2/N3 hysteresis holds with zero arousal veto. */ admitted: boolean;
  /** Replay mode evaluated. */ mode: TmrMode;
  /** Explicit veto reason or `"none"`. */ veto_reason: string;
  /** Evidence classification (`contested_research`). */ evidence_class: "contested_research";
  /** Effective cue peak ceiling in dBFS (<= -24). */ effective_peak_dbfs: number;
  /** Enforced cosine ramp in ms (>= 500). */ ramp_ms: number;
  /** Optional causal sleep-gate telemetry snapshot. */ gate_snapshot: {
    /** Current non-clinical gate stage label. */ stage: string;
    /** Remaining post-arousal cooldown in seconds. */ cooldown_remaining_s: number;
    /** Accumulated sustained N2/N3 seconds. */ sustained_n2_n3_s: number;
  } | null;
}
/** Input to create a 24-hour TMR plan. */
export interface TmrPlanCreateInput {
  /** Selected deterministic cue preset. */ cue_id: TmrCueId;
  /** Daytime study/skill topic label (1..160 chars). */ learning_label: string;
  /** Replay mode (`gated_eeg` default). */ mode: TmrMode;
  /** Explicit open-loop opt-in (required for `open_loop`). */ open_loop_opt_in: boolean;
  /** Explicit warning acknowledgement (required for `open_loop`). */ open_loop_warning_acknowledged: boolean;
}
/** Input to render a bounded sleep-audio slice or capped TMR cue WAV. */
export interface SleepAudioRenderInput {
  /** Sleep audio session mode or `"tmr_cue"`. */ session_type: SleepAudioMode | "tmr_cue";
  /** Total logical session duration in seconds (1..28800). */ duration_seconds?: number;
  /** Slice starting offset in seconds. */ offset_seconds?: number;
  /** Bounded slice duration in seconds (0.25..60). */ chunk_seconds?: number;
  /** Starting stage for `sleep_induction`. */ start_stage?: "wake" | "n1" | "n2" | "n3" | "rem";
  /** Ending stage for `sleep_induction`. */ end_stage?: "wake" | "n1" | "n2" | "n3" | "rem";
  /** Owned TMR plan identifier (required for `gated_sleep` and `open_loop_sleep`). */ plan_id?: string;
  /** Cue preset when `session_type === "tmr_cue"`. */ cue_id?: TmrCueId;
  /** Context for `tmr_cue` (`daytime_audition`, `open_loop_sleep`, or `gated_sleep`). */ cue_context?: "daytime_audition" | "open_loop_sleep" | "gated_sleep";
  /** Explicit open-loop opt-in when rendering an open-loop sleep cue. */ open_loop_opt_in?: boolean;
  /** Explicit warning acknowledgement when rendering an open-loop sleep cue. */ open_loop_warning_acknowledged?: boolean;
}
/** Rendered WAV audio blob paired with verified server evidence and peak headers. */
export interface RenderedSleepAudio {
  /** Decodable stereo 16-bit WAV audio blob. */ blob: Blob;
  /** Evidence tier reported by the server header. */ evidenceClass: string;
  /** Effective peak level in dBFS reported by the server header. */ peakDbfs: string;
  /** Validated rendered slice duration in seconds reported by the server header. */ sliceSeconds: number;
}
/** Optional causal gate tuning parameters passed when evaluating EEG/IMU telemetry. */
export interface TmrGateEvaluateOptions {
  /** Optional IMU delta-g samples aligned sample-for-sample with `eegUv`. */ imuDeltaG?: number[];
  /** Sampling rate in Hz (default 256). */ sampleRateHz?: number;
  /** Reset an idle stateful per-plan gate before evaluating (refused during active cooldown). */ resetGate?: boolean;
}
