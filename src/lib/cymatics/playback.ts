// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cymatics playback consent and observed-frame mapping
import { controls, study } from "./admission";
import type { ImageControls, Study } from "./contracts";

/** Permit playback only while visible and both motion preferences allow it. */
export function playbackAllowed(): boolean {
  return document.visibilityState === "visible" && document.documentElement.dataset.reduceMotion !== "true" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Observe actual visibility and OS/app motion changes; the caller revokes previous consent. */
export function observePlaybackPolicy(change: () => void): () => void {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const observer = new MutationObserver(change);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-reduce-motion"] });
  document.addEventListener("visibilitychange", change);
  motion.addEventListener("change", change);
  return () => { observer.disconnect(); document.removeEventListener("visibilitychange", change); motion.removeEventListener("change", change); };
}

/** Read a bounded numeric frame from the existing shared player's actual analyser. */
export function playingFrame(analyser: AnalyserNode): Extract<Study, { kind: "spectrum" }> {
  if (!Number.isInteger(analyser.fftSize) || analyser.fftSize < 32 || analyser.fftSize > 32768) throw new Error("Unsupported audio analyser frame size");
  const samples = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(samples);
  return study({ kind: "spectrum", signal: Array.from(samples), frequencies: null, sample_rate: analyser.context.sampleRate });
}

/** Map real PCM/peak observations only to studies with an explicitly supported audio relationship. */
export function followedControls(base: ImageControls, frame: Extract<Study, { kind: "spectrum" }>, peak: number | null): ImageControls | null {
  if (peak === null) return null;
  switch (base.study.kind) {
    case "spectrum": return controls({ ...base, study: frame });
    case "faraday": case "chladni": return controls({ ...base, study: { ...base.study, frequency: peak } });
    default: return null;
  }
}
