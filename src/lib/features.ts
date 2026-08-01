// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Feature registry. The single source of truth for which surfaces are
// live (real backend, real data) versus prepared-but-locked ("Coming soon").
// A surface is only ever "live" once it genuinely works end-to-end with real
// data — no fabricated or empty data is shown to users. Locked surfaces advertise
// the roadmap honestly and flip to "live" as the backend foundation unlocks them.

export type FeatureStatus = "live" | "coming_soon";

export interface Feature {
  /** Stable key. */
  key: string;
  /** Display name. */
  label: string;
  /** Grouping for the discover page. */
  category: string;
  /** One-line description of what it does / will do. */
  description: string;
  /** Route for a live feature; omitted for coming-soon. */
  href?: string;
  status: FeatureStatus;
  /** For coming-soon: what it is blocked on (shown subtly to set expectations). */
  blockedOn?: string;
}

export const FEATURES: Feature[] = [
  // ── Practice — the core entrainment experience (all live) ──────────────
  { key: "session", label: "Session", category: "Practice", status: "live", href: "/session", description: "Play an adaptive entrainment session with live phase and frequency." },
  { key: "studio", label: "Studio", category: "Practice", status: "live", href: "/studio", description: "Craft tones, mixes and multichannel generators." },
  { key: "mixer", label: "Mixer", category: "Practice", status: "live", href: "/mixer", description: "Layer and balance multiple channels." },
  { key: "plans", label: "Plans", category: "Practice", status: "live", href: "/plans", description: "Multi-stage session plans with constant-power crossfades." },
  { key: "breathe", label: "Breathe", category: "Practice", status: "live", href: "/breathe", description: "Visual paced-breathing guide on real pattern timings." },
  { key: "generator", label: "Generator", category: "Practice", status: "live", href: "/generator", description: "Generate a staged protocol blueprint for a goal." },
  { key: "gamma", label: "Gamma (GENUS)", category: "Practice", status: "live", href: "/gamma", description: "The 40 Hz GENUS gamma protocol, contraindications and research." },

  // ── Wellness — tracking and guidance ──────────────────────────────────
  { key: "therapy", label: "Therapy library", category: "Wellness", status: "live", href: "/therapy", description: "Evidence-based CBT/DBT/ACT exercises and assessments." },
  { key: "mood", label: "Mood journal", category: "Wellness", status: "live", href: "/mood", description: "Log mood, energy, anxiety and sleep; weekly summary." },
  { key: "closedloop", label: "Biofeedback", category: "Wellness", status: "live", href: "/closedloop", description: "Closed-loop HRV adaptation during a session." },
  { key: "ai_coach", label: "AI coach", category: "Wellness", status: "coming_soon", description: "Conversational guidance that adapts your protocol to how you respond.", blockedOn: "language model integration" },
  { key: "predictive", label: "Wellness forecast", category: "Wellness", status: "coming_soon", description: "Forecast mood, sleep and HRV trends from your history.", blockedOn: "accumulated personal history" },
  { key: "voice", label: "Voice check-in", category: "Wellness", status: "coming_soon", description: "Acoustic voice biomarkers as a low-effort state measure.", blockedOn: "acoustic analysis (real DSP)" },

  // ── Insight — progress and context ────────────────────────────────────
  { key: "evs", label: "EVS dashboard", category: "Insight", status: "live", href: "/evs", description: "Live Entrainment Verification Score — proof the brain is tracking the target, with an A–F session grade." },
  { key: "biometrics", label: "Biometrics", category: "Insight", status: "live", href: "/biometrics", description: "Live HRV (RMSSD/SDNN/LF·HF) and EEG band powers, peak frequency and artifact detection." },
  { key: "theta_gamma", label: "Theta–gamma", category: "Insight", status: "live", href: "/theta-gamma", description: "Measure real phase-amplitude coupling — the memory-binding mechanism — across named modes." },
  { key: "rewards", label: "Rewards", category: "Insight", status: "live", href: "/rewards", description: "Level, XP, streak and the global leaderboard." },
  { key: "space", label: "Space weather", category: "Insight", status: "live", href: "/spaceweather", description: "Geomagnetic and Schumann conditions plus an entrainment outlook." },
  { key: "analytics", label: "Analytics", category: "Insight", status: "live", href: "/analytics", description: "Real practice metrics, trends, goals and insights from your recorded sessions." },
  { key: "history", label: "Session history", category: "Insight", status: "live", href: "/sessions-history", description: "Your past sessions with an EVS replay of any captured telemetry." },
  { key: "scpn", label: "SCPN physics core", category: "Insight", status: "live", href: "/scpn", description: "Drive the live UPDE engine — sixteen coupled layers, the coherence order parameter and SEC." },
  { key: "cosmic", label: "COSMIC observatory", category: "Insight", status: "live", href: "/cosmos", description: "An accessible ecliptic sky wheel with shareable time/location context, typed evidence layers, source custody, uncertainty, offline fallback and explicit unavailable-provider states." },

  // ── Devices — biosignal sources ───────────────────────────────────────
  { key: "devices", label: "Devices", category: "Devices", status: "live", href: "/devices", description: "Connect EEG / HR devices or a synthetic source." },
  { key: "wearables", label: "Wearables", category: "Devices", status: "coming_soon", description: "Sync Oura, WHOOP, Apple Watch and more via a unified API.", blockedOn: "wearable provider integrations" },
  { key: "fnirs", label: "fNIRS brain imaging", category: "Devices", status: "coming_soon", description: "Mendi-style fNIRS neurofeedback.", blockedOn: "real fNIRS device integration" },
  { key: "cgm", label: "Glucose (CGM)", category: "Devices", status: "coming_soon", description: "Continuous glucose context for metabolic protocols.", blockedOn: "CGM provider integration" },

  // ── Community ─────────────────────────────────────────────────────────
  { key: "community", label: "Community", category: "Community", status: "coming_soon", description: "Follow others, join group sessions and challenges.", blockedOn: "a member base" },
  { key: "marketplace", label: "Marketplace", category: "Community", status: "coming_soon", description: "Discover and share protocols.", blockedOn: "curated protocol content" },

  // ── Immersive ─────────────────────────────────────────────────────────
  { key: "webxr", label: "VR / WebXR", category: "Immersive", status: "coming_soon", description: "Immersive VR session environments.", blockedOn: "WebXR scene build" },
  { key: "spatial", label: "Spatial audio", category: "Immersive", status: "coming_soon", description: "3D spatialised entrainment audio.", blockedOn: "spatial render pipeline" },

  // ── Account ───────────────────────────────────────────────────────────
  // `profiles` is a stable registry/telemetry key; only the product term and
  // canonical route change. `/profiles` remains a compatibility route.
  { key: "profiles", label: "Sound presets", category: "Account", status: "live", href: "/sound-presets", description: "Save, preview and remove custom tone presets." },
  { key: "membership", label: "Membership", category: "Account", status: "live", href: "/membership", description: "Compare tiers, upgrade and manage billing." },
  { key: "language", label: "Language & access", category: "Account", status: "live", href: "/language", description: "Interface language and accessibility preferences." },
  { key: "security", label: "Security (2FA)", category: "Account", status: "live", href: "/security", description: "Enable TOTP two-factor authentication and manage recovery codes." },
  { key: "mail", label: "Mail preferences", category: "Account", status: "live", href: "/mail/preferences", description: "Manage optional mail consent and required account notices." },
  { key: "privacy", label: "Privacy & data", category: "Account", status: "live", href: "/privacy", description: "Manage optional processing and clear first-party browser data." },

  // ── Clinical & research ───────────────────────────────────────────────
  { key: "clinical", label: "Clinical validation", category: "Clinical & research", status: "coming_soon", description: "Outcome tracking and real-world-evidence reporting.", blockedOn: "a consented outcome cohort" },
  { key: "sdk", label: "Developer SDK", category: "Clinical & research", status: "coming_soon", description: "White-label SDK and API access for partners.", blockedOn: "partner programme" },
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

export const LIVE_COUNT = FEATURES.filter((f) => f.status === "live").length;
export const COMING_SOON_COUNT = FEATURES.filter((f) => f.status === "coming_soon").length;
