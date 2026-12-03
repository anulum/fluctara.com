// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cross-origin-isolated local-WASM closed-loop engine default resolution

import type { AudioRouteAssessment, ClosedLoopWorkletMode } from "./closedloop-worklet-engine";

/** Selectable closed-loop actuation engine on /closedloop. */
export type ClosedLoopEngineChoice = "server_macro" | ClosedLoopWorkletMode;

/** Browser capability and route qualification inputs for resolving the default closed-loop engine. */
export interface ClosedLoopEnvironmentProbe {
  /** Whether globalThis.crossOriginIsolated is true (COOP/COEP active). */
  crossOriginIsolated: boolean;
  /** Whether SharedArrayBuffer is exposed for the lock-free SPSC sensor ring. */
  hasSharedArrayBuffer: boolean;
  /** Whether Web Audio AudioWorkletNode is exposed. */
  hasAudioWorklet: boolean;
  /** Optional preferred Tier-1 local WASM mode when a measured < 40 ms wired route is qualified. */
  preferTier1Mode?: ClosedLoopWorkletMode;
  /** Optional measured route assessment from `assessAudioRouteLatency`. */
  routeAssessment?: AudioRouteAssessment | null;
}

/** Resolved default actuation engine and honest fallback/qualification explanation. */
export interface InitialClosedLoopResolution {
  /** Default engine selected on page load. */
  engine: ClosedLoopEngineChoice;
  /** True when the browser supports cross-origin-isolated local WebAssembly AudioWorklet execution. */
  localWasmCapable: boolean;
  /** True only when a measured wired route under 40 ms qualified Tier-1 sub-cycle actuation. */
  tier1Qualified: boolean;
  /** Explicit qualification boundary note when local WASM defaults to 0.1 Hz RSA rather than Tier-1. */
  tier1QualificationNote: string | null;
  /** Explicit caller-facing reason when falling back to server_macro, or null when local WASM is selected. */
  fallbackReason: string | null;
}

/** Probe the active browser runtime for cross-origin isolation, SharedArrayBuffer, and AudioWorklet. */
export function probeClosedLoopEnvironment(): ClosedLoopEnvironmentProbe {
  const g = globalThis as unknown as {
    crossOriginIsolated?: unknown;
    SharedArrayBuffer?: unknown;
    AudioWorkletNode?: unknown;
    AudioContext?: unknown;
    webkitAudioContext?: unknown;
  };
  const hasAudioCtx =
    typeof g.AudioContext === "function" || typeof g.webkitAudioContext === "function";
  const hasWorklet = hasAudioCtx && typeof g.AudioWorkletNode === "function";
  return {
    crossOriginIsolated: g.crossOriginIsolated === true,
    hasSharedArrayBuffer: typeof g.SharedArrayBuffer === "function",
    hasAudioWorklet: hasWorklet,
    routeAssessment: null,
  };
}

/**
 * Resolve the initial closed-loop engine: default to local WebAssembly AudioWorklet (`0.1 Hz RSA`,
 * requiring zero server WebSocket) when cross-origin isolated with SharedArrayBuffer and
 * AudioWorklet available. Tier-1 sub-cycle modes (`sws_plas`, `theta_gamma_pac`) are selected only
 * when an explicit measured wired route assessment proves `< 40 ms` latency (`tier1Admissible`);
 * otherwise the route stays on `rsa_baroreflex` and states the qualification boundary explicitly.
 * Falls back to `server_macro` with a visible reason when cross-origin isolation or WebAudio
 * prerequisites are unavailable.
 */
export function resolveInitialClosedLoopEngine(
  probe: ClosedLoopEnvironmentProbe = probeClosedLoopEnvironment(),
): InitialClosedLoopResolution {
  if (!probe.crossOriginIsolated) {
    return {
      engine: "server_macro",
      localWasmCapable: false,
      tier1Qualified: false,
      tier1QualificationNote: null,
      fallbackReason:
        "Server macro fallback: cross-origin isolation (COOP/COEP) is not active in this browser context.",
    };
  }
  if (!probe.hasSharedArrayBuffer || !probe.hasAudioWorklet) {
    return {
      engine: "server_macro",
      localWasmCapable: false,
      tier1Qualified: false,
      tier1QualificationNote: null,
      fallbackReason:
        "Server macro fallback: SharedArrayBuffer or AudioWorklet is unavailable in this browser.",
    };
  }
  const tier1Qualified = probe.routeAssessment?.tier1Admissible === true;
  if (tier1Qualified && probe.preferTier1Mode && probe.preferTier1Mode !== "rsa_baroreflex") {
    return {
      engine: probe.preferTier1Mode,
      localWasmCapable: true,
      tier1Qualified: true,
      tier1QualificationNote: null,
      fallbackReason: null,
    };
  }
  return {
    engine: "rsa_baroreflex",
    localWasmCapable: true,
    tier1Qualified,
    tier1QualificationNote: tier1Qualified
      ? null
      : "Local WASM runs without a server WebSocket; Tier-1 sub-cycle modes (SWS PLAS, EEG θ–γ PAC) require a measured wired audio route under 40 ms at start.",
    fallbackReason: null,
  };
}
