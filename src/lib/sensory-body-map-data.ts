// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Anatomical sensory body map contract data (measurements, outputs, and loops)

import { OPENBCI_EXG, SHARED_EXG_SELECTORS } from "@/lib/brainflow-exg";

/** Anatomical viewing plane rendered by the body figure. */
export type BodyView = "anterior" | "posterior";

/** Direction of a sensory interface relative to the user's body. */
export type SensoryDirection = "measures" | "acts";

/** Loading lifecycle of the server device catalogue backing the body map. */
export type CatalogLoadState = "loading" | "loaded" | "error";

/** Honest catalogue integration status displayed for each interface. */
export type SensoryStatus =
  | "adapter_implemented_unqualified"
  | "browser_surface_unqualified"
  | "simulated_unqualified"
  | "operator_access_required"
  | "not_integrated"
  | "catalog_unconfirmed";

/** Runtime stream or actuation state shown live on the body map. */
export type SensoryLiveState = "live" | "simulated" | "refused" | "idle";

/** Two-dimensional anchor position inside the 280 × 520 anatomical SVG viewBox. */
export interface BodyPoint {
  /** Horizontal SVG coordinate in user units (0–280). */
  readonly x: number;
  /** Vertical SVG coordinate in user units (0–520). */
  readonly y: number;
}

/** Per-view marker coordinates for one anatomical sensory site. */
export interface BodyPointByView {
  /** Marker coordinate on the anterior (front) anatomical figure, when visible. */
  readonly anterior?: BodyPoint;
  /** Marker coordinate on the posterior (back) anatomical figure, when visible. */
  readonly posterior?: BodyPoint;
}

/** Static contract specification for one anatomical sensory or actuation site. */
export interface SensorySiteSpec {
  /** Stable identifier matching the site marker and inspector controls. */
  readonly id: string;
  /** Short human-readable site label shown in the legend and inspector. */
  readonly label: string;
  /** Anatomical region name describing placement on the human body. */
  readonly regionLabel: string;
  /** Whether this site measures biosignals or delivers sensory output. */
  readonly direction: SensoryDirection;
  /**
   * Fallback after the catalogue loads. An independent browser interface
   * can share a site with a planned device. This fallback never claims
   * that a server adapter is available.
   */
  readonly unmatchedClaim: "browser_surface_unqualified" | "not_integrated";
  /** Anatomical planes on which this site marker appears. */
  readonly views: readonly BodyView[];
  /** Marker coordinates per anatomical viewing plane. */
  readonly coords: BodyPointByView;
  /** Plain-language summary of what is sensed or delivered at this site. */
  readonly summary: string;
  /** Physiological or sensory modalities associated with this site. */
  readonly modalities: readonly string[];
  /** Backend catalogue `device_type` identifiers mapped to this site. */
  readonly catalogueDeviceTypes: readonly string[];
  /** Connection types with an established stream mapping, independent of catalogue placement. */
  readonly connectionDeviceTypes: readonly string[];
  /** Browser sensor-bus stream prefixes or plugin identifiers mapped to this site. */
  readonly browserStreamPrefixes: readonly string[];
  /** Device examples and planned integrations. Consult the live catalogue for status. */
  readonly plannedDevices: readonly string[];
  /** True when the site reflects active shared audio output playback. */
  readonly audioOutput: boolean;
}

/** Specification of one closed-loop measure → decide → act pathway on the figure. */
export interface FeedbackLoopSpec {
  /** Stable identifier for selecting the loop overlay. */
  readonly id: string;
  /** Concise display name for the closed-loop pathway. */
  readonly label: string;
  /** Anatomical site identifier where the loop senses the body. */
  readonly sourceSiteId: string;
  /** Anatomical site identifier where the loop delivers output. */
  readonly targetSiteId: string;
  /** Short description of the measured physiological quantity. */
  readonly measuresSummary: string;
  /** Short description of the deterministic controller decision rule. */
  readonly decidesSummary: string;
  /** Short description of the actuated sensory stimulus. */
  readonly actsSummary: string;
  /** Label of the controller in the illustrative signal path. */
  readonly controller: string;
  /** Optional second sensor or actuator participating in the pathway. */
  readonly companionSiteId?: string;
}

// The sensor coordinates stay in a single reference frame as the user changes planes.
const OUTLINE =
  "M140 22C159 22 170 36 169 57Q174 54 170 68L165 72Q164 85 152 94L153 107" +
  "Q155 113 184 118Q209 119 211 150L219 186Q229 200 228 218L231 255" +
  "Q240 266 245 282L241 285L236 274L242 301L238 306L234 287L236 310L231 312" +
  "L227 289L228 308L224 306L219 288L218 274L221 257Q201 224 204 208L189 167" +
  "Q191 180 184 202Q179 216 186 243Q197 276 189 314L179 373Q186 395 178 424" +
  "L170 464Q169 473 181 485L181 492Q170 496 157 493L157 474L159 463L152 410" +
  "Q151 389 154 374L146 328Q144 297 140 290Q136 297 134 328L126 374" +
  "Q129 389 128 410L121 463L123 474L123 493Q110 496 99 492L99 485" +
  "Q111 473 110 464L102 424Q94 395 101 373L91 314Q83 276 94 243Q101 216 96 202" +
  "Q89 180 91 167L76 208Q79 224 59 257L62 274L61 288L56 306L52 308L53 289" +
  "L49 312L44 310L46 287L42 306L38 301L44 274L39 285L35 282Q40 266 49 255" +
  "L52 218Q51 200 61 186L69 150Q71 119 96 118Q125 113 127 107L128 94" +
  "Q116 85 115 72L110 68Q106 54 111 57C110 36 121 22 140 22Z";

/** Static anatomical contour paths for anterior and posterior human figures (280 × 520 viewBox). */
export interface AnatomySvgPaths {
  /** Outer anatomical silhouette path in the 280 × 520 viewBox. */
  readonly silhouette: string;
  /** Internal anatomical guide paths (cranium, ribcage, sternum or spine). */
  readonly guides: readonly string[];
}

/** Anatomical figure contours for front (anterior) and back (posterior) views. */
export const ANATOMY_SVG_PATHS: Readonly<Record<BodyView, AnatomySvgPaths>> = {
  anterior: {
    silhouette: OUTLINE,
    guides: [
      "M118 54 Q140 42 162 54",
      "M140 124 L140 232",
      "M106 154 C118 144 162 144 174 154 C178 184 172 214 160 228 L120 228 C108 214 102 184 106 154 Z",
      "M112 246 Q140 264 168 246",
    ],
  },
  posterior: {
    silhouette: OUTLINE,
    guides: [
      "M140 96 L140 286",
      "M112 136 L132 168 L110 186 Z",
      "M168 136 L148 168 L170 186 Z",
      "M120 278 Q140 296 160 278",
    ],
  },
};

/** Sources that can deliver measured beat intervals, shared with the 3D pulse. */
export const HEART_INTERVAL_SOURCES: readonly string[] = [
  "generic_ble_hr", "polar_h10", "synthetic_hr", "movesense_hr2", "movesense_flash",
];

// BrainFlow files retain the ECG input on these three models. They do
// not supply a separate ECG clock or a live connection to the map.
const SYNCHRONI_ECG = ["synchroni_trio", "synchroni_octo", "ob3000"];
const SYNCHRONI_EEG = [...SYNCHRONI_ECG, "ob5000max", "synchroni_neo", "synchroni_uno"];
const SHARED_EXG = [...SHARED_EXG_SELECTORS.keys()];
// Planned eego electrode placements are catalogue entries only. The
// driver can return either volts or ohms in the same rows.
const EEGO_MODELS = [
  "ant_neuro_ee_410",
  "ant_neuro_ee_411",
  "ant_neuro_ee_430",
  "ant_neuro_ee_211",
  "ant_neuro_ee_212",
  "ant_neuro_ee_213",
  "ant_neuro_ee_214",
  "ant_neuro_ee_215",
  "ant_neuro_ee_221",
  "ant_neuro_ee_222",
  "ant_neuro_ee_223",
  "ant_neuro_ee_224",
  "ant_neuro_ee_225",
  "ant_neuro_ee_511",
] as const;
/** USB recorders whose onboard motion has no fixed anatomical placement. */
export const KNIGHT_BOARDS = ["neuropawn_knight", "neuropawn_knight_imu"] as const;
const MUSE_EEG_MOTION = [
  "muse_2016", "muse_2016_bled", "muse_s_bled", "muse_2_bled",
] as const;

/** The 280-unit diagram turns around its centre line, keeping each device on the same limb. */
function pairedAnchor(x: number, y: number): BodyPointByView {
  return { anterior: { x, y }, posterior: { x: 280 - x, y } };
}

/** Complete set of 20 anatomical sensory measurement and actuation interfaces. */
export const SENSORY_SITE_SPECS: readonly SensorySiteSpec[] = [
  {
    id: "scalp-eeg",
    label: "Scalp EEG",
    regionLabel: "Scalp (10–20 montage)",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior", "posterior"],
    coords: { anterior: { x: 140, y: 34 }, posterior: { x: 140, y: 38 } },
    summary:
      "Cortical EEG rhythms and slow-wave phase across OpenBCI, Muse, BrainBit, Enophone, Callibri, FreeEEG, IronBCI, Neurosity Crown, and LSL streams.",
    modalities: ["EEG", "Slow-wave phase", "Band power"],
    catalogueDeviceTypes: ["synthetic_eeg", ...EEGO_MODELS, ...SYNCHRONI_EEG, "muse_2", "muse_s", "brainbit", "brainbit_bled", "enophone", ...KNIGHT_BOARDS, "pieeg", ...MUSE_EEG_MOTION, "callibri_eeg", ...SHARED_EXG, "neurosity_crown", "unicorn_hybrid_black", "emotiv_epoc_x", "emotiv_insight", "focuscalm", "lsl_stream"],
    connectionDeviceTypes: [
      "synthetic_eeg",
      "muse_2",
      "muse_s",
      "brainbit",
      "brainbit_bled", "enophone", ...KNIGHT_BOARDS,
      ...MUSE_EEG_MOTION,
      "callibri_eeg",
      ...SHARED_EXG,
      "neurosity_crown",
      "lsl_stream",
    ],
    browserStreamPrefixes: ["ble.muse.eeg", "openbci.cyton", "openbci.ganglion"],
    plannedDevices: ["Emotiv EPOC X", "Emotiv Insight", "FocusCalm"],
    audioOutput: false,
  },
  {
    id: "forehead-fnirs",
    label: "Forehead fNIRS",
    regionLabel: "Prefrontal cortex (forehead)",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior"],
    coords: { anterior: { x: 126, y: 49 } },
    summary: "Prefrontal optical haemodynamics (HbO₂ / HbR) for future optical neurofeedback.",
    modalities: ["fNIRS"],
    catalogueDeviceTypes: ["mendi_fnirs"],
    connectionDeviceTypes: ["mendi_fnirs"],
    browserStreamPrefixes: [],
    plannedDevices: ["Mendi", "NIRx (LSL)", "Artinis (LSL)"],
    audioOutput: false,
  },
  {
    id: "forehead-ppg",
    label: "Forehead PPG",
    regionLabel: "Forehead (optical pulse)",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior"],
    coords: { anterior: { x: 154, y: 49 } },
    summary: "Optical forehead photoplethysmography from Muse 2 and Muse S headsets.",
    modalities: ["PPG", "Pulse waveform"],
    catalogueDeviceTypes: ["muse_2", "muse_s"],
    // Local BrainFlow starts in p21. Only browser optical streams go live here.
    connectionDeviceTypes: [],
    browserStreamPrefixes: ["ble.muse.ppg"],
    plannedDevices: [],
    audioOutput: false,
  },
  {
    id: "head-motion",
    label: "Head Motion IMU",
    regionLabel: "Cranial / temple IMU",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior", "posterior"],
    coords: pairedAnchor(167, 56),
    summary: "Head accelerometer and gyroscope telemetry for posture and movement artefact vetting.",
    modalities: ["IMU", "Motion"],
    catalogueDeviceTypes: ["muse_2", "muse_s", ...MUSE_EEG_MOTION],
    connectionDeviceTypes: ["muse_2", "muse_s", ...MUSE_EEG_MOTION],
    browserStreamPrefixes: ["ble.muse.acc", "ble.muse.gyro"],
    plannedDevices: [],
    audioOutput: false,
  },
  {
    id: "eyes-gaze",
    label: "Eye movement (EOG)",
    regionLabel: "Around the eyes",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior"],
    coords: { anterior: { x: 126, y: 63 } },
    summary: "Assign a physical OpenBCI row to EOG to record voltage around the eyes. Optical gaze tracking and pupil measurements are planned.",
    modalities: ["EOG"],
    catalogueDeviceTypes: OPENBCI_EXG,
    connectionDeviceTypes: OPENBCI_EXG,
    browserStreamPrefixes: [],
    plannedDevices: ["Pupil Labs", "Tobii", "Gazepoint"],
    audioOutput: false,
  },
  {
    id: "eyes-visual",
    label: "Visual Stimuli",
    regionLabel: "Ocular (screen visual field)",
    direction: "acts",
    unmatchedClaim: "browser_surface_unqualified",
    views: ["anterior"],
    coords: { anterior: { x: 154, y: 63 } },
    summary: "On-screen cymatics and isoluminant visual field stimuli with photosensitivity guards.",
    modalities: ["Visual field", "Cymatics"],
    catalogueDeviceTypes: [],
    connectionDeviceTypes: [],
    browserStreamPrefixes: [],
    plannedDevices: [],
    audioOutput: false,
  },
  {
    id: "ears-audio",
    label: "Dichotic & Binaural Audio",
    regionLabel: "Bilateral ears (headphones)",
    direction: "acts",
    unmatchedClaim: "browser_surface_unqualified",
    views: ["anterior", "posterior"],
    coords: pairedAnchor(112, 66),
    summary:
      "Dichotic headphone carriers, binaural beats, functional soundscapes, and slow-wave pink-noise cues.",
    modalities: ["Dichotic audio", "Binaural beats", "Acoustic cues"],
    catalogueDeviceTypes: [],
    connectionDeviceTypes: [],
    browserStreamPrefixes: [],
    plannedDevices: [],
    audioOutput: true,
  },
  {
    id: "mouth-nose-breath",
    label: "Acoustic Breath Phase",
    regionLabel: "Mouth and nose (microphone)",
    direction: "measures",
    unmatchedClaim: "browser_surface_unqualified",
    views: ["anterior"],
    coords: { anterior: { x: 140, y: 81 } },
    summary: "On-device acoustic inhalation and exhalation phase tracking through the local microphone.",
    modalities: ["Acoustic respiration"],
    catalogueDeviceTypes: [],
    connectionDeviceTypes: [],
    browserStreamPrefixes: [],
    plannedDevices: [],
    audioOutput: false,
  },
  {
    id: "face-body-expression",
    label: "Facial & Somatic Expression",
    regionLabel: "Face and somatic posture",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior", "posterior"],
    coords: { anterior: { x: 156, y: 80 }, posterior: { x: 119, y: 132 } },
    summary: "Expressive somatic and facial neuromuscular dynamics reserved for explicit opt-in capture.",
    modalities: ["Somatic expression", "sEMG"],
    catalogueDeviceTypes: [],
    connectionDeviceTypes: [],
    browserStreamPrefixes: [],
    plannedDevices: ["Open-protocol sEMG / IMU"],
    audioOutput: false,
  },
  {
    id: "chest-ecg",
    label: "Chest ECG & R–R",
    regionLabel: "Lower sternum / chest strap",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior"],
    coords: { anterior: { x: 148, y: 164 } },
    summary: "ECG rows report voltage. HRV and RSA pacing require a source that also supplies beat-to-beat R–R intervals.",
    modalities: ["ECG", "R–R intervals", "HRV"],
    catalogueDeviceTypes: ["synthetic_hr", "polar_h10", "movesense_hr2", "movesense_flash", "lief", "callibri_ecg", ...SYNCHRONI_ECG, ...SHARED_EXG],
    connectionDeviceTypes: ["polar_h10", "synthetic_hr", "callibri_ecg", "movesense_hr2", "movesense_flash", ...SHARED_EXG],
    browserStreamPrefixes: ["ble.polar_pmd.ecg", "ble.polar_pmd.rr", "ble.hr"],
    plannedDevices: [],
    audioOutput: false,
  },
  {
    id: "chest-hr",
    label: "Bluetooth Heart Rate",
    regionLabel: "Chest / optical strap (0x180D)",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior"],
    coords: { anterior: { x: 126, y: 154 } },
    summary: "Standard Bluetooth SIG 0x180D heart-rate straps and Polar Verity Sense optical PPI.",
    modalities: ["Heart rate", "R–R intervals", "Optical PPI"],
    catalogueDeviceTypes: ["generic_ble_hr", "polar_verity", "heartmath"],
    connectionDeviceTypes: HEART_INTERVAL_SOURCES,
    browserStreamPrefixes: ["ble.hr", "ble.polar_verity.ppi"],
    plannedDevices: [],
    audioOutput: false,
  },
  {
    id: "chest-motion",
    label: "Chest Accelerometer",
    regionLabel: "Sternum / chest strap IMU",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior"],
    coords: { anterior: { x: 160, y: 146 } },
    summary: "Triaxial chest acceleration from Polar H10 PMD for posture and motion screening.",
    modalities: ["Accelerometer", "Posture"],
    catalogueDeviceTypes: ["polar_h10", "movesense_hr2", "movesense_flash"],
    connectionDeviceTypes: ["polar_h10"],
    browserStreamPrefixes: ["ble.polar_pmd.acc"],
    plannedDevices: ["Movesense HR2 / Flash"],
    audioOutput: false,
  },
  {
    id: "thorax-breath",
    label: "Respiration Belt",
    regionLabel: "Thorax / abdomen belt",
    direction: "measures",
    unmatchedClaim: "browser_surface_unqualified",
    views: ["anterior"],
    coords: { anterior: { x: 140, y: 204 } },
    summary:
      "Web Serial reads belt effort from NDJSON frames. This local input is independent of the Spire catalogue entry.",
    modalities: ["Respiration", "Breath phase"],
    catalogueDeviceTypes: ["spire"],
    connectionDeviceTypes: [],
    browserStreamPrefixes: ["serial.biosignal"],
    plannedDevices: ["Dual-RIP respiration belts"],
    audioOutput: false,
  },
  {
    id: "torso-tactile",
    label: "Multichannel Tactile Stem",
    regionLabel: "Torso, sternum & dorsal spine",
    direction: "acts",
    unmatchedClaim: "browser_surface_unqualified",
    views: ["anterior", "posterior"],
    coords: { anterior: { x: 140, y: 238 }, posterior: { x: 140, y: 186 } },
    summary:
      "Discrete multichannel vibroacoustic transducer output routed across admitted body sites.",
    modalities: ["Vibroacoustic haptics", "Multichannel stem"],
    catalogueDeviceTypes: [],
    connectionDeviceTypes: [],
    browserStreamPrefixes: [],
    plannedDevices: [],
    audioOutput: false,
  },
  {
    id: "surface-emg",
    label: "Surface EMG",
    regionLabel: "Muscle surface (placement varies)",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior", "posterior"],
    coords: pairedAnchor(74, 186),
    summary: "The upper arm illustrates one possible recording site. Callibri has an EMG mode. Assign a physical input to EMG on a shared electrode board.",
    modalities: ["Surface EMG"],
    catalogueDeviceTypes: ["callibri_emg", "gforce_pro", "gforce_dual", ...SHARED_EXG],
    connectionDeviceTypes: ["callibri_emg", ...SHARED_EXG],
    browserStreamPrefixes: [],
    plannedDevices: [],
    audioOutput: false,
  },
  {
    id: "arm-glucose",
    label: "Interstitial Glucose",
    regionLabel: "Upper arm (CGM)",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior", "posterior"],
    coords: pairedAnchor(206, 186),
    summary: "Interstitial glucose telemetry via future vendor-authorised bridges.",
    modalities: ["Glucose"],
    catalogueDeviceTypes: ["dexcom", "freestyle_libre"],
    connectionDeviceTypes: ["dexcom", "freestyle_libre"],
    browserStreamPrefixes: [],
    plannedDevices: ["Dexcom", "FreeStyle Libre"],
    audioOutput: false,
  },
  {
    id: "wrist-autonomic",
    label: "Skin Temp, EDA & Wrist PPG",
    regionLabel: "Forearm / wrist",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior", "posterior"],
    coords: pairedAnchor(55, 246),
    summary:
      "The original Shimmer3 GSR+ provides finger EDA and Bluetooth thermometers report temperature. " +
      "Polar Verity Sense PMD provides optical PPG. Live EmotiBit connections are disabled. " +
      "The backend can replay audited channels from existing files after a version check.",
    modalities: ["EDA", "Skin temperature", "PPG"],
    catalogueDeviceTypes: ["generic_ble_plx", "generic_ble_thermometer", "emotibit", "shimmer3_gsr_plus"],
    // EmotiBit file playback is independent of live telemetry.
    connectionDeviceTypes: ["shimmer3_gsr_plus"],
    browserStreamPrefixes: ["ble.polar_verity.ppg"],
    plannedDevices: [],
    audioOutput: false,
  },
  {
    id: "wrist-wearables",
    label: "Wearable Sleep & HRV",
    regionLabel: "Wrist / finger wearables",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior", "posterior"],
    coords: pairedAnchor(225, 246),
    summary:
      "Compare sleep duration and activity over time. Available readings vary by provider. " +
      "Once configured, Oura, WHOOP and Withings can import saved records with your consent. " +
      "Fitbit imports through Google Health require fresh Google OAuth consent. " +
      "These imports cannot drive live feedback.",
    modalities: ["Sleep duration", "HRV", "Activity"],
    catalogueDeviceTypes: ["oura_ring", "whoop_band", "fitbit", "garmin", "samsung_health", "huawei_health", "apple_watch", "withings", "eightsleep", "terra_unified"],
    connectionDeviceTypes: ["apple_watch", "garmin"],
    browserStreamPrefixes: [],
    plannedDevices: ["Apple Watch", "Garmin"],
    audioOutput: false,
  },
  {
    id: "wrist-apollo",
    label: "Wrist Vibrotactile Wearable",
    regionLabel: "Wrist actuator (Apollo)",
    direction: "acts",
    unmatchedClaim: "not_integrated",
    views: ["anterior", "posterior"],
    coords: pairedAnchor(228, 269),
    summary: "Low-frequency wearable vibrotactile wrist stimulation.",
    modalities: ["Wearable haptics"],
    catalogueDeviceTypes: ["apollo_neuro"],
    connectionDeviceTypes: ["apollo_neuro"],
    browserStreamPrefixes: [],
    plannedDevices: ["Apollo"],
    audioOutput: false,
  },
  {
    id: "hands-haptics",
    label: "Handheld Controller Haptics",
    regionLabel: "Palms / hands (WebHID)",
    direction: "acts",
    unmatchedClaim: "browser_surface_unqualified",
    views: ["anterior", "posterior"],
    coords: { anterior: { x: 46, y: 298 }, posterior: { x: 234, y: 298 } },
    summary: "DualSense and Joy-Con WebHID tactile actuators with explicit safety screening.",
    modalities: ["WebHID haptics"],
    catalogueDeviceTypes: [],
    connectionDeviceTypes: [],
    browserStreamPrefixes: [],
    plannedDevices: [],
    audioOutput: false,
  },
];

/** Five closed-loop measure → decide → act pathways drawable across the figure. */
export const FEEDBACK_LOOP_SPECS: readonly FeedbackLoopSpec[] = [
  {
    id: "server-macro",
    label: "Server Macro (HRV → Beat)",
    sourceSiteId: "chest-ecg",
    targetSiteId: "ears-audio",
    measuresSummary: "Heart rhythm & HRV telemetry from chest ECG or BLE strap",
    decidesSummary: "Server closed-loop coordinator evaluates bounded macro adaptation rules",
    actsSummary: "Modulates dichotic beat frequency over headphones within safety ceilings",
    controller: "Server",
  },
  {
    id: "sws-plas",
    label: "SWS PLAS (Up-State → Pink Noise)",
    sourceSiteId: "scalp-eeg",
    targetSiteId: "ears-audio",
    measuresSummary: "Scalp EEG slow-wave (0.5–1.5 Hz) up-state phase",
    decidesSummary: "Phase-locked acoustic stimulation detector gates verified up-state peaks",
    actsSummary: "Triggers brief, level-capped pink-noise bursts to headphones",
    controller: "Slot 0",
  },
  {
    id: "theta-gamma-pac",
    label: "θ–γ PAC (Theta → Gamma Envelope)",
    sourceSiteId: "scalp-eeg",
    targetSiteId: "ears-audio",
    measuresSummary: "Scalp EEG theta-band (4–8 Hz) instantaneous phase",
    decidesSummary: "Sub-cycle phase-lock controller aligns gamma modulation to theta troughs/peaks",
    actsSummary: "Shapes gamma-rate amplitude envelope in the dichotic audio engine",
    controller: "Slot 1",
  },
  {
    id: "rsa-01hz",
    label: "0.1 Hz RSA (R–R → Resonance Pacing)",
    sourceSiteId: "chest-ecg",
    targetSiteId: "torso-tactile",
    companionSiteId: "ears-audio",
    measuresSummary: "Beat-to-beat R–R interval oscillation near 0.1 Hz",
    decidesSummary: "Resonance-frequency tracker locks breathing target to peak RSA coherence",
    actsSummary: "Guides inhalation/exhalation rhythm across acoustic and tactile pacer cues",
    controller: "Slot 2",
  },
  {
    id: "breath-pacer",
    label: "Breath Pacer (Phase → Visual/Audio Cue)",
    sourceSiteId: "thorax-breath",
    targetSiteId: "eyes-visual",
    companionSiteId: "mouth-nose-breath",
    measuresSummary: "Thoracic belt or acoustic microphone respiration phase",
    decidesSummary: "Breath-phase state machine tracks inhale, hold, and exhale transitions",
    actsSummary: "Drives isoluminant visual breath pacer and optional haptic/audio cues",
    controller: "Slot 3",
  },
];
