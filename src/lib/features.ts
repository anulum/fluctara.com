// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared route catalogue and product availability labels

/** Product presentation, independent of an account's membership. */
export type FeatureStatus = "available" | "preview" | "lab" | "unavailable";

/** One discoverable destination or explicitly unavailable planned capability. */
export interface Feature {
  /** Stable key. */
  key: string;
  /** Display name. */
  label: string;
  /** Grouping for the discover page. */
  category: string;
  /** One-line description of what it does / will do. */
  description: string;
  /** Existing destination; omitted for unavailable features. */
  href?: string;
  /** Product maturity; does not certify the user's device or provider. */
  status: FeatureStatus;
  /** Localised primary navigation key; omitted for discovery-only entries. */
  navKey?: string;
  /** Header disclosure group; membership never removes purchased library access. */
  navGroup?: "listen" | "create" | "practice" | "account";
  /** Existing compatibility routes that retain the canonical active marker. */
  aliases?: readonly string[];
  /** Existing catalogue requirement; not a new route-level access restriction. */
  membershipFeature?: string;
  /** Registered operation policy; independent of commercial catalogue membership. */
  capabilityKey?: string;
  /** Required implementation or setup for unavailable features. */
  blockedOn?: string;
}

/** Shared menu and discovery catalogue; source presence alone is not release proof. */
export const FEATURES: Feature[] = [
  // ── Practice — listening tools and previews ──────────────
  { key: "session", navGroup: "listen", label: "Session", category: "Practice", status: "preview", href: "/session", navKey: "session", description: "Play an adaptive entrainment session with live phase and frequency." },
  { key: "together", navGroup: "listen", label: "Listen together", category: "Practice", status: "preview", href: "/session/together", navKey: "together", description: "Listen to a protocol together with two to ten people on a shared clock." },
  { key: "studio", navGroup: "create", label: "Studio", category: "Practice", status: "preview", href: "/studio", navKey: "studio", description: "Craft tones, mixes and multichannel generators." },
  { key: "mixer", navGroup: "create", label: "Mixer", category: "Practice", status: "preview", href: "/mixer", navKey: "mixer", description: "Layer and balance multiple channels." },
  { key: "plans", navGroup: "listen", label: "Plans", category: "Practice", status: "preview", href: "/plans", navKey: "plans", description: "Multi-stage session plans with constant-power crossfades." },
  { key: "arsis", navGroup: "listen", capabilityKey: "practice.arsis.workspace", label: "ARSIS suggestions", category: "Practice", status: "preview", href: "/arsis", navKey: "arsis", description: "Compare editorial sound suggestions, save your preferences, explicitly play declared tones and record your own source-labelled feedback." },
  { key: "breathe", navGroup: "practice", label: "Breathe", category: "Practice", status: "available", href: "/breathe", navKey: "breathe", description: "Visual paced-breathing guide on real pattern timings." },
  { key: "generator", navGroup: "create", label: "Generator", category: "Practice", status: "preview", href: "/generator", navKey: "generate", description: "Generate a staged protocol blueprint for a goal." },
  { key: "vagus", navGroup: "practice", label: "Vagal rhythms", category: "Practice", status: "lab", href: "/vagus", navKey: "vagus", description: "Play a vagal rhythm live on an adjustable 100–600 Hz carrier, amplitude-modulated or binaural, and render it as a WAV." },
  { key: "protocol_audio", navGroup: "practice", label: "Protocol audio", category: "Practice", status: "lab", href: "/protocol-audio", navKey: "protocolAudio", description: "Render 40 Hz gamma, HRV breathing-pacer and tinnitus sounds with your own parameters." },
  { key: "gamma", navGroup: "practice", label: "Gamma (GENUS)", category: "Practice", status: "lab", href: "/gamma", navKey: "gamma", description: "The 40 Hz GENUS gamma protocol, contraindications and research." },

  // ── Wellness — tracking and guidance ──────────────────────────────────
  { key: "sleep", navGroup: "practice", capabilityKey: "practice.sleep.journal", label: "Sleep and dream journal", category: "Wellness", status: "preview", href: "/sleep", navKey: "sleep", description: "Keep your own reported sleep stages, dream narratives and civil-clock preferences with explicit source labels." },
  { key: "therapy", navGroup: "practice", label: "Therapy library", category: "Wellness", status: "preview", href: "/therapy", navKey: "therapy", description: "CBT, DBT and ACT exercises, crisis contacts and questionnaires." },
  { key: "tracker", navGroup: "practice", label: "Tracker", category: "Wellness", status: "available", href: "/tracker", navKey: "tracker", description: "Record how you feel and what your body did; today in your own time zone, and how one measure has moved." },
  { key: "schedule", navGroup: "practice", label: "Audio schedule", category: "Wellness", status: "available", href: "/schedule", navKey: "schedule", description: "Set your own listening times, inspect every planning rule and export calendar reminders." },
  { key: "mood", navGroup: "practice", label: "Mood journal", category: "Wellness", status: "preview", href: "/mood", navKey: "mood", description: "Log mood, energy, anxiety and sleep; weekly summary." },
  { key: "closedloop", navGroup: "practice", membershipFeature: "tab:biofeedback", label: "Biofeedback", category: "Wellness", status: "lab", href: "/closedloop", navKey: "biofeedback", description: "Closed-loop HRV adaptation during a session." },
  { key: "ai_coach", label: "AI coach", category: "Wellness", status: "unavailable", description: "Conversational guidance that adapts your protocol to how you respond.", blockedOn: "language model integration" },
  { key: "predictive", label: "Wellness forecast", category: "Wellness", status: "unavailable", description: "Forecast mood, sleep and HRV trends from your history.", blockedOn: "accumulated personal history" },
  { key: "voice", label: "Voice check-in", category: "Wellness", status: "unavailable", description: "Acoustic voice biomarkers as a low-effort state measure.", blockedOn: "acoustic analysis (real DSP)" },

  // ── Insight — progress and context ────────────────────────────────────
  { key: "evidence-findings", navGroup: "create", capabilityKey: "insight.findings.workspace", label: "Evidence findings", category: "Insight", status: "lab", href: "/evidence/findings", navKey: "findings", description: "Record source-bound observations, preserve corrections and full history, review non-mutating proposals and explicitly export your findings." },
  { key: "evs", label: "EVS dashboard", category: "Insight", status: "lab", href: "/evs", description: "Inspect experimental entrainment metrics from captured EEG; scores do not establish a clinical benefit or prove entrainment." },
  { key: "biometrics", label: "Biometrics", category: "Insight", status: "lab", href: "/biometrics", description: "Live HRV (RMSSD/SDNN/LF·HF) and EEG band powers, peak frequency and artifact detection." },
  { key: "theta_gamma", label: "Theta–gamma", category: "Insight", status: "lab", href: "/theta-gamma", description: "Inspect phase-amplitude coupling metrics from supplied signals; a metric does not establish memory improvement." },
  { key: "progress", navGroup: "practice", capabilityKey: "insight.progress.overview", label: "Progress", category: "Insight", status: "preview", href: "/progress", navKey: "progress", description: "Review source-labelled practice reports, server-timed rewards, your level and achievement criteria." },
  { key: "rewards", navGroup: "practice", label: "Rewards", category: "Insight", status: "preview", href: "/rewards", navKey: "rewards", description: "Level, XP, streak and the opt-in leaderboard." },
  { key: "space", navGroup: "create", label: "Space weather", category: "Insight", status: "preview", href: "/spaceweather", navKey: "space", description: "Estimated planetary Kp and solar wind measured by NOAA SWPC." },
  { key: "analytics", membershipFeature: "tab:analytics", label: "Analytics", category: "Insight", status: "preview", href: "/analytics", description: "Real practice metrics, trends, goals and insights from your recorded sessions." },
  { key: "history", label: "Session history", category: "Insight", status: "preview", href: "/sessions-history", description: "Your past sessions with an EVS replay of any captured telemetry." },
  { key: "scpn", membershipFeature: "scpn_live_bridge", label: "SCPN physics core", category: "Insight", status: "lab", href: "/scpn", description: "Drive the live UPDE engine — sixteen coupled layers, the coherence order parameter and SEC." },
  { key: "ssgf", membershipFeature: "tab:ssgf", capabilityKey: "practice.ssgf.workspace", navGroup: "practice", navKey: "ssgf", label: "SSGF geometry lab", category: "Insight", status: "lab", href: "/ssgf", description: "Explore native geometry, coherence and audio intent in separate account and connection workspaces." },
  { key: "sacred_geometry", navGroup: "create", navKey: "sacredGeometry", label: "Sacred geometry", category: "Insight", status: "lab", href: "/sacred-geometry", description: "Isoluminant WebGPU/WebGL2 sacred geometry, 13-petal polar array and audible carrier synthesis." },
  { key: "body_atlas", navGroup: "create", navKey: "bodyAtlas", label: "Body atlas", category: "Insight", status: "preview", href: "/body-atlas", description: "Symbolic chakra, local-time circadian TCM meridian and 16-layer SCPN reference atlas." },
  { key: "coherence", navGroup: "practice", navKey: "coherence", label: "Coherence simulation", category: "Practice", status: "lab", href: "/coherence", description: "Sixteen-layer Kuramoto coherence simulation with separate simulation and optional manual input." },
  { key: "cosmic", navGroup: "create", label: "COSMIC observatory", category: "Insight", status: "preview", href: "/cosmos", navKey: "cosmos", description: "An accessible ecliptic sky wheel with shareable time/location context, typed evidence layers, source custody, uncertainty, offline fallback and explicit unavailable-provider states." },
  { key: "visuals", label: "Visual gallery", category: "Insight", status: "preview", href: "/visuals", description: "Search motionless samples of real signal and artistic renderers, with explicit export and visual-dose limits." },

  // ── Devices — biosignal sources ───────────────────────────────────────
  { key: "devices", navGroup: "practice", membershipFeature: "device_integration", label: "Devices", category: "Devices", status: "lab", href: "/devices", navKey: "devices", description: "Connect EEG / HR devices or a synthetic source." },
  { key: "wearables", label: "Wearables", category: "Devices", status: "unavailable", description: "Sync Oura, WHOOP, Apple Watch and more via a unified API.", blockedOn: "wearable provider integrations" },
  { key: "fnirs", label: "fNIRS brain imaging", category: "Devices", status: "unavailable", description: "Mendi-style fNIRS neurofeedback.", blockedOn: "real fNIRS device integration" },
  { key: "cgm", label: "Glucose (CGM)", category: "Devices", status: "unavailable", description: "Continuous glucose context for metabolic protocols.", blockedOn: "CGM provider integration" },

  // ── Community ─────────────────────────────────────────────────────────
  { key: "community", label: "Community", category: "Community", status: "unavailable", description: "Follow others, join group sessions and challenges.", blockedOn: "a member base" },
  { key: "marketplace", label: "Marketplace", category: "Community", status: "unavailable", description: "Discover and share protocols.", blockedOn: "curated protocol content" },

  // ── Immersive ─────────────────────────────────────────────────────────
  { key: "webxr", label: "VR / WebXR", category: "Immersive", status: "unavailable", description: "Immersive VR session environments.", blockedOn: "WebXR scene build" },
  { key: "spatial", label: "Spatial audio", category: "Immersive", status: "unavailable", description: "3D spatialised entrainment audio.", blockedOn: "spatial render pipeline" },

  { key: "library", navGroup: "listen", label: "Purchased library", category: "Account", status: "available", href: "/library", navKey: "library", description: "Access your independently purchased products." },
  { key: "experiments", navGroup: "create", label: "Experiments", category: "Insight", status: "lab", href: "/experiments", navKey: "experiments", description: "Build and inspect personal study protocols and observations." },
  { key: "neuron_model", navGroup: "create", capabilityKey: "model.lif.workspace", label: "Single-neuron model", category: "Insight", status: "lab", href: "/neuron-model", navKey: "neuron_model", description: "Replay a synthetic neuron, compare frequency grids, save your settings and export model results." },
  { key: "cymatics", membershipFeature: "tab:cymatics", navGroup: "create", label: "Cymatics", category: "Insight", status: "lab", href: "/cymatics", navKey: "cymatics", description: "Create mathematical studies, follow explicitly selected playing audio, save controls and download exact PNG/replay JSON results." },
  { key: "discover", navGroup: "create", label: "Discover", category: "Account", status: "available", href: "/discover", navKey: "discover", description: "Explore available tools, previews and research features." },
  { key: "setup", navGroup: "account", label: "Setup", category: "Account", status: "available", href: "/onboarding", navKey: "setup", description: "Set up your account and listening preferences." },
  { key: "calibration", navGroup: "account", label: "Calibration passport", category: "Account", status: "lab", href: "/calibration", navKey: "calibration", description: "Check your headphones, measure your hearing thresholds per ear and keep your calibration with its source." },

  // ── Account ───────────────────────────────────────────────────────────
  // `profiles` is a stable registry/telemetry key; only the product term and
  // canonical route change. `/profiles` remains a compatibility route.
  { key: "profiles", navGroup: "create", label: "Sound presets", category: "Account", status: "available", href: "/sound-presets", navKey: "profiles", aliases: ["/profiles"], description: "Save, preview and remove custom tone presets." },
  { key: "membership", navGroup: "account", label: "Membership", category: "Account", status: "available", href: "/membership", navKey: "membership", description: "Compare tiers, upgrade and manage billing." },
  { key: "language", navGroup: "account", label: "Language & access", category: "Account", status: "available", href: "/language", navKey: "language", description: "Interface language and accessibility preferences." },
  { key: "security", navGroup: "account", label: "Security (2FA)", category: "Account", status: "available", href: "/security", navKey: "security", description: "Enable TOTP two-factor authentication and manage recovery codes." },
  { key: "mail", navGroup: "account", label: "Mail preferences", category: "Account", status: "available", href: "/mail/preferences", navKey: "mail", description: "Manage optional mail consent and required account notices." },
  { key: "privacy", navGroup: "account", label: "Privacy & data", category: "Account", status: "available", href: "/privacy", navKey: "privacy", description: "Manage optional processing and clear first-party browser data." },

  // ── Clinical & research ───────────────────────────────────────────────
  { key: "clinical", label: "Clinical validation", category: "Clinical & research", status: "unavailable", description: "Outcome tracking and real-world-evidence reporting.", blockedOn: "a consented outcome cohort" },
  { key: "sdk", label: "Developer SDK", category: "Clinical & research", status: "unavailable", description: "White-label SDK and API access for partners.", blockedOn: "partner programme" },
];

/** Features grouped by category, preserving declaration order. */
export function featuresByCategory(): { category: string; items: Feature[] }[] {
  const order: string[] = [];
  const map = new Map<string, Feature[]>();
  for (const f of FEATURES) {
    if (!map.has(f.category)) {
      map.set(f.category, []);
      order.push(f.category);
    }
    map.get(f.category)!.push(f);
  }
  return order.map((category) => ({ category, items: map.get(category)! }));
}

/** Number of planned capabilities without a runnable destination. */
export const UNAVAILABLE_COUNT = FEATURES.filter((f) => f.status === "unavailable").length;

/** Header entries come from the same registry as Discover. */
export const NAVIGATION = FEATURES.filter((feature) => feature.navKey && feature.href);
