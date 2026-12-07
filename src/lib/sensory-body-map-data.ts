// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Anatomical sensory body map contract data (measurements, outputs, and loops)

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
   * Static status used exclusively for non-catalogue interfaces
   * (those with an empty `catalogueDeviceTypes` list) once the server
   * device catalogue has loaded. Server-catalogued interfaces never fall
   * back to a static adapter claim.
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
  /** Browser sensor-bus stream prefixes or plugin identifiers mapped to this site. */
  readonly browserStreamPrefixes: readonly string[];
  /** Planned devices listed honestly alongside implemented adapters. */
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
  /** SVG cubic-Bézier path connecting source and target on the anterior view. */
  readonly anteriorPath: string;
  /** SVG cubic-Bézier path connecting source and target on the posterior view. */
  readonly posteriorPath: string;
}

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
    silhouette:
      "M140 24 C159 24 171 39 171 61 C171 78 162 92 153 98 L155 113 " +
      "C176 116 198 124 209 140 L226 218 L244 294 C247 306 239 315 231 312 " +
      "C225 310 221 301 217 288 L200 220 L191 168 L187 224 C186 248 189 272 192 296 " +
      "L184 402 L180 486 C179 496 164 497 161 486 L154 396 L146 314 L134 314 " +
      "L126 396 L119 486 C116 497 101 496 100 486 L96 402 L88 296 " +
      "C91 272 94 248 93 224 L89 168 L80 220 L63 288 C59 301 55 310 49 312 " +
      "C41 315 33 306 36 294 L54 218 L71 140 C82 124 104 116 125 113 L127 98 " +
      "C118 92 109 78 109 61 C109 39 121 24 140 24 Z",
    guides: [
      "M118 54 Q140 42 162 54",
      "M140 124 L140 232",
      "M106 154 C118 144 162 144 174 154 C178 184 172 214 160 228 L120 228 C108 214 102 184 106 154 Z",
      "M112 246 Q140 264 168 246",
    ],
  },
  posterior: {
    silhouette:
      "M140 24 C159 24 171 39 171 61 C171 78 162 92 153 98 L155 113 " +
      "C176 116 198 124 209 140 L226 218 L244 294 C247 306 239 315 231 312 " +
      "C225 310 221 301 217 288 L200 220 L191 168 L187 224 C186 248 189 272 192 296 " +
      "L184 402 L180 486 C179 496 164 497 161 486 L154 396 L146 314 L134 314 " +
      "L126 396 L119 486 C116 497 101 496 100 486 L96 402 L88 296 " +
      "C91 272 94 248 93 224 L89 168 L80 220 L63 288 C59 301 55 310 49 312 " +
      "C41 315 33 306 36 294 L54 218 L71 140 C82 124 104 116 125 113 L127 98 " +
      "C118 92 109 78 109 61 C109 39 121 24 140 24 Z",
    guides: [
      "M140 96 L140 286",
      "M112 136 L132 168 L110 186 Z",
      "M168 136 L148 168 L170 186 Z",
      "M120 278 Q140 296 160 278",
    ],
  },
};

/** Complete set of 19 anatomical sensory measurement and actuation interfaces. */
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
      "Cortical EEG rhythms and slow-wave phase across OpenBCI, Muse, Neurosity Crown, and LSL streams.",
    modalities: ["EEG", "Slow-wave phase", "Band power"],
    catalogueDeviceTypes: [
      "synthetic_eeg",
      "openbci_cyton",
      "openbci_cyton_daisy",
      "openbci_ganglion",
      "muse_2",
      "muse_s",
      "neurosity_crown",
      "lsl_generic",
    ],
    browserStreamPrefixes: ["ble.muse", "openbci.cyton", "openbci.ganglion"],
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
    browserStreamPrefixes: ["ble.muse"],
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
    coords: { anterior: { x: 164, y: 58 }, posterior: { x: 164, y: 58 } },
    summary: "Head accelerometer and gyroscope telemetry for posture and movement artefact vetting.",
    modalities: ["IMU", "Motion"],
    catalogueDeviceTypes: ["muse_2", "muse_s"],
    browserStreamPrefixes: ["ble.muse"],
    plannedDevices: [],
    audioOutput: false,
  },
  {
    id: "eyes-gaze",
    label: "Eyes Gaze & Pupillometry",
    regionLabel: "Ocular (gaze tracking)",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior"],
    coords: { anterior: { x: 126, y: 63 } },
    summary: "Gaze coordinates, blink rate, and pupil diameter tracking.",
    modalities: ["Gaze", "Pupillometry", "EOG"],
    catalogueDeviceTypes: [],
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
    coords: { anterior: { x: 108, y: 66 }, posterior: { x: 108, y: 66 } },
    summary:
      "Dichotic headphone carriers, binaural beats, functional soundscapes, and slow-wave pink-noise cues.",
    modalities: ["Dichotic audio", "Binaural beats", "Acoustic cues"],
    catalogueDeviceTypes: [],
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
    views: ["anterior"],
    coords: { anterior: { x: 156, y: 80 } },
    summary: "Expressive somatic and facial neuromuscular dynamics reserved for explicit opt-in capture.",
    modalities: ["Somatic expression", "sEMG"],
    catalogueDeviceTypes: [],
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
    summary: "Single-lead chest ECG and beat-to-beat R–R intervals for HRV and 0.1 Hz RSA pacing.",
    modalities: ["ECG", "R–R intervals", "HRV"],
    catalogueDeviceTypes: ["polar_h10", "synthetic_hr"],
    browserStreamPrefixes: ["ble.polar_pmd", "ble.hr"],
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
    catalogueDeviceTypes: ["ble_hr_generic", "polar_h10", "synthetic_hr"],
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
    catalogueDeviceTypes: ["polar_h10"],
    browserStreamPrefixes: ["ble.polar_pmd"],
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
    summary: "Continuous respiratory effort and phase streamed over WebSerial NDJSON.",
    modalities: ["Respiration", "Breath phase"],
    catalogueDeviceTypes: [],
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
    coords: { anterior: { x: 74, y: 186 }, posterior: { x: 206, y: 186 } },
    summary: "Interstitial glucose telemetry via future vendor-authorised bridges.",
    modalities: ["Glucose"],
    catalogueDeviceTypes: ["dexcom_cgm", "freestyle_libre"],
    browserStreamPrefixes: [],
    plannedDevices: ["Dexcom", "FreeStyle Libre"],
    audioOutput: false,
  },
  {
    id: "wrist-autonomic",
    label: "Skin Temp, EDA & Wrist PPG",
    regionLabel: "Forearm / wrist (EmotiBit & Polar Verity Sense)",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior"],
    coords: { anterior: { x: 60, y: 248 } },
    summary:
      "Electrodermal activity, skin temperature, and optical PPG via EmotiBit or Polar Verity Sense PMD.",
    modalities: ["EDA", "Skin temperature", "PPG"],
    catalogueDeviceTypes: ["emotibit"],
    browserStreamPrefixes: ["ble.polar_verity"],
    plannedDevices: ["Shimmer3 GSR+"],
    audioOutput: false,
  },
  {
    id: "wrist-wearables",
    label: "Wearable Sleep & HRV",
    regionLabel: "Wrist / finger wearables",
    direction: "measures",
    unmatchedClaim: "not_integrated",
    views: ["anterior"],
    coords: { anterior: { x: 220, y: 248 } },
    summary: "Overnight sleep, recovery, and HRV summaries from consumer rings and watches.",
    modalities: ["Sleep stages", "HRV", "Activity"],
    catalogueDeviceTypes: ["oura_ring", "whoop_band", "apple_watch", "garmin_watch"],
    browserStreamPrefixes: [],
    plannedDevices: ["Oura", "Whoop", "Apple Watch", "Garmin", "Fitbit", "Withings"],
    audioOutput: false,
  },
  {
    id: "wrist-apollo",
    label: "Wrist Vibrotactile Wearable",
    regionLabel: "Wrist actuator (Apollo)",
    direction: "acts",
    unmatchedClaim: "not_integrated",
    views: ["anterior"],
    coords: { anterior: { x: 212, y: 266 } },
    summary: "Low-frequency wearable vibrotactile wrist stimulation.",
    modalities: ["Wearable haptics"],
    catalogueDeviceTypes: ["apollo_neuro"],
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
    anteriorPath: "M148 164 C112 142 96 106 108 66",
    posteriorPath: "M140 186 C106 154 96 108 108 66",
  },
  {
    id: "sws-plas",
    label: "SWS PLAS (Up-State → Pink Noise)",
    sourceSiteId: "scalp-eeg",
    targetSiteId: "ears-audio",
    measuresSummary: "Scalp EEG slow-wave (0.5–1.5 Hz) up-state phase",
    decidesSummary: "Phase-locked acoustic stimulation detector gates verified up-state peaks",
    actsSummary: "Triggers brief, level-capped pink-noise bursts to headphones",
    anteriorPath: "M140 34 C116 32 104 46 108 66",
    posteriorPath: "M140 38 C116 36 104 48 108 66",
  },
  {
    id: "theta-gamma-pac",
    label: "θ–γ PAC (Theta → Gamma Envelope)",
    sourceSiteId: "scalp-eeg",
    targetSiteId: "ears-audio",
    measuresSummary: "Scalp EEG theta-band (4–8 Hz) instantaneous phase",
    decidesSummary: "Sub-cycle phase-lock controller aligns gamma modulation to theta troughs/peaks",
    actsSummary: "Shapes gamma-rate amplitude envelope in the dichotic audio engine",
    anteriorPath: "M140 34 C132 52 122 64 108 66",
    posteriorPath: "M140 38 C132 54 122 64 108 66",
  },
  {
    id: "rsa-01hz",
    label: "0.1 Hz RSA (R–R → Resonance Pacing)",
    sourceSiteId: "chest-ecg",
    targetSiteId: "mouth-nose-breath",
    measuresSummary: "Beat-to-beat R–R interval oscillation near 0.1 Hz",
    decidesSummary: "Resonance-frequency tracker locks breathing target to peak RSA coherence",
    actsSummary: "Guides inhalation/exhalation rhythm across acoustic and tactile pacer cues",
    anteriorPath: "M148 164 C166 138 164 104 140 81",
    posteriorPath: "M140 186 C158 148 158 106 140 66",
  },
  {
    id: "breath-pacer",
    label: "Breath Pacer (Phase → Visual/Audio Cue)",
    sourceSiteId: "thorax-breath",
    targetSiteId: "eyes-visual",
    measuresSummary: "Thoracic belt or acoustic microphone respiration phase",
    decidesSummary: "Breath-phase state machine tracks inhale, hold, and exhale transitions",
    actsSummary: "Drives isoluminant visual breath pacer and optional haptic/audio cues",
    anteriorPath: "M140 204 C182 162 184 102 154 63",
    posteriorPath: "M140 186 C178 148 178 96 140 66",
  },
];
