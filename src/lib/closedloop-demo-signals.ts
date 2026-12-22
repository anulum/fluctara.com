// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Synthetic demonstration signals for the local closed-loop worklet without a sensor
import { simulateRrInterval } from "./closedloop";
import type { ClosedLoopEngineChoice } from "./closedloop-defaults";
import type { WorkletSampleIngestInput } from "./closedloop-worklet-engine";
import { safetyPeakSample } from "./safety-actuator";

const DEMO_RATE_HZ = 250;
const DEMO_BLOCK = 10;
const RR_EVERY_TICKS = 25;

/** One pump tick of the demonstration: what to feed the worklet, and the cursor after it. */
export interface ClosedLoopDemoStep {
  /** Samples for the worklet, or `null` on a tick that feeds nothing. */
  readonly ingest: WorkletSampleIngestInput | null;
  /** The simulated R-R interval in milliseconds this tick produced, or `null`. */
  readonly rrMs: number | null;
  /** Safety inputs of this tick. The interval is a heart signal and never an EEG peak. */
  readonly safety: {
    /** Heart rate in beats per minute, or `null` when this tick has none. */
    readonly hrBpm: number | null;
    /** Largest EEG magnitude in microvolts, or `null` when this tick has none. */
    readonly eegPeakUv: number | null;
  };
  /** Sample cursor to pass to the next tick. */
  readonly cursor: number;
}

function cosineBlock(cursor: number, amplitude: number, hz: number): Float64Array {
  const samples = new Float64Array(DEMO_BLOCK);
  for (let i = 0; i < DEMO_BLOCK; i += 1) {
    samples[i] = amplitude * Math.cos((2 * Math.PI * hz * (cursor + i)) / DEMO_RATE_HZ);
  }
  return samples;
}

/**
 * The synthetic signal one pump tick feeds the worklet while no sensor is paired, labelled as
 * simulated by the page. SWS PLAS gets a 0.85 Hz slow wave on slot 0 and θ–γ PAC a 6 Hz theta
 * wave on slot 1, ten samples at 250 Hz per tick. The RSA paradigm gets one simulated R-R
 * interval on slot 2 every 25 ticks. Amplitudes scale with `coherence`, floored at 0.1.
 */
export function closedLoopDemoStep(
  mode: ClosedLoopEngineChoice,
  cursor: number,
  coherence: number,
): ClosedLoopDemoStep {
  const coh = Math.max(0.1, coherence);
  if (mode === "sws_plas" || mode === "theta_gamma_pac") {
    const slow = mode === "sws_plas";
    const samples = cosineBlock(cursor, (slow ? 60 : 35) * coh, slow ? 0.85 : 6.0);
    return {
      ingest: {
        slotIdx: slow ? 0 : 1,
        samples,
        sampleRateHz: DEMO_RATE_HZ,
        clockUncertaintyNs: 500_000,
      },
      rrMs: null,
      safety: { hrBpm: null, eegPeakUv: safetyPeakSample(samples) },
      cursor: cursor + DEMO_BLOCK,
    };
  }
  const next = cursor + 1;
  if (next % RR_EVERY_TICKS !== 1) {
    return { ingest: null, rrMs: null, safety: { hrBpm: null, eegPeakUv: null }, cursor: next };
  }
  const rrMs = simulateRrInterval(coh, next / RR_EVERY_TICKS);
  return {
    ingest: { slotIdx: 2, samples: [rrMs], sampleRateHz: 1, clockUncertaintyNs: 1_000_000 },
    rrMs,
    safety: { hrBpm: 60_000 / rrMs, eegPeakUv: null },
    cursor: next,
  };
}
