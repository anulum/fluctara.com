// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Functional harmonic carriers, velvet-pink envelopes, and `-16 LUFS` mastering

import { authenticatedFetch } from "./api";
import { TRUE_PEAK_FIR, type AcousticDoseSnapshot } from "./acoustic-dose";

/** Maximum single-call synthesis span in stereo frames. */
export const MAX_FUNCTIONAL_SAMPLES = 2_000_000;
/** Default ITU-R BS.1770-5 integrated loudness target in LUFS. */
export const DEFAULT_TARGET_LUFS = -16;
/** Default true-peak ceiling in dBTP. */
export const DEFAULT_CEILING_DBTP = -1;

const PHI = 0.5 * (1 + Math.sqrt(5));
const GOLDEN_ANGLE = 2 * Math.PI * (1 - 1 / PHI);
const KASDIN_ORDER = 16;
const KASDIN_POLE_RADIUS = 0.995;
const MAX_LINEAR_MAKEUP_GAIN = 10 ** (24 / 20);

const ISO226_40_PHON: readonly (readonly [number, number])[] = [
  [20, 99.9],
  [50, 73.4],
  [100, 56.4],
  [200, 46.5],
  [400, 40.8],
  [500, 40.0],
  [800, 38.2],
  [1000, 40.0],
  [1500, 38.7],
  [2000, 35.5],
  [3000, 31.0],
  [4000, 27.0],
  [5000, 30.0],
  [8000, 41.5],
  [12500, 59.0],
];

/** Supported claim-governed tuning profile identifiers. */
export type TuningProfileId =
  | "standard_440"
  | "verdi_432"
  | "cosmic_octave_136_10"
  | "schumann_harmonic_7_83"
  | "golden_lattice_phi";

/** Supported three-voice harmonic ratio templates. */
export type ChordVoicingId =
  | "major_just"
  | "minor_just"
  | "perfect_fifth_octave"
  | "golden_phi"
  | "schumann_modes";

/** Non-clinical claim stages permitted by `fluctara.claims.policy` for tuning profiles. */
export type NonClinicalClaimStage = "cultural" | "exploratory";

/** Governance record for one tuning or functional carrier family. */
export interface TuningGovernanceProfile {
  /** Stable profile identifier. */
  readonly profile_id: TuningProfileId | "velvet_pink" | "tonnetz_5limit_ji";
  /** Human-readable tuning or carrier title. */
  readonly title: string;
  /** Nominal reference pitch or fundamental frequency in hertz. */
  readonly reference_hz: number;
  /** Default dichotic root carrier frequency in hertz. */
  readonly default_root_hz: number;
  /** Immutable origin class governed by `fluctara.claims.policy`. */
  readonly claim_origin: "cultural_record" | "experimental_lab";
  /** Declared non-clinical intended use governed by `fluctara.claims.policy`. */
  readonly claim_intended_use: "cultural_context" | "exploratory_hypothesis";
  /** Non-clinical claim stage (`cultural` or `exploratory`). */
  readonly claim_stage: NonClinicalClaimStage;
  /** Explicit non-clinical evidence boundary statement. */
  readonly evidence_boundary: string;
}

/** Governance metadata matching `TUNING_PROFILES` in `fluctara.audio.functional_carriers`. */
export const TUNING_PROFILES: Readonly<Record<TuningProfileId, TuningGovernanceProfile>> = {
  standard_440: {
    profile_id: "standard_440",
    title: "ISO 16 Concert Pitch (440 Hz)",
    reference_hz: 440,
    default_root_hz: 220,
    claim_origin: "experimental_lab",
    claim_intended_use: "exploratory_hypothesis",
    claim_stage: "exploratory",
    evidence_boundary:
      "Standard acoustic reference pitch; dichotic beat perception is an exploratory sensory hypothesis, not a clinical treatment.",
  },
  verdi_432: {
    profile_id: "verdi_432",
    title: "Historical Scientific / Verdi Pitch (432 Hz)",
    reference_hz: 432,
    default_root_hz: 216,
    claim_origin: "cultural_record",
    claim_intended_use: "cultural_context",
    claim_stage: "cultural",
    evidence_boundary:
      "Historical concert tuning preference; no verified physiological or clinical advantage over 440 Hz.",
  },
  cosmic_octave_136_10: {
    profile_id: "cosmic_octave_136_10",
    title: "Earth-Year 32nd Octave C# (136.10 Hz)",
    reference_hz: 136.1,
    default_root_hz: 136.1,
    claim_origin: "cultural_record",
    claim_intended_use: "cultural_context",
    claim_stage: "cultural",
    evidence_boundary:
      "Symbolic astronomical-octave convention used in contemplative music; cultural context only, not a biological resonance claim.",
  },
  schumann_harmonic_7_83: {
    profile_id: "schumann_harmonic_7_83",
    title: "Schumann Octave Harmonic (7.83 Hz / 250.56 Hz)",
    reference_hz: 7.83,
    default_root_hz: 250.56,
    claim_origin: "experimental_lab",
    claim_intended_use: "exploratory_hypothesis",
    claim_stage: "exploratory",
    evidence_boundary:
      "Earth-ionosphere cavity fundamental mapped to audible octaves; exploratory rhythmic hypothesis, not electromagnetic coupling.",
  },
  golden_lattice_phi: {
    profile_id: "golden_lattice_phi",
    title: "Golden-Ratio Interval & Phase Lattice (phi)",
    reference_hz: 216 * PHI,
    default_root_hz: 216,
    claim_origin: "cultural_record",
    claim_intended_use: "cultural_context",
    claim_stage: "cultural",
    evidence_boundary:
      "Irrational interval spacing reducing low-order harmonic coincidence; aesthetic and cultural context only.",
  },
};

/** Claim-firewall metadata for narrowband `1/f^alpha` velvet-pink carriers. */
export const VELVET_PINK_GOVERNANCE: TuningGovernanceProfile = {
  profile_id: "velvet_pink",
  title: "Narrowband 1/f^alpha Velvet-Pink Neural Envelope",
  reference_hz: 220,
  default_root_hz: 220,
  claim_origin: "experimental_lab",
  claim_intended_use: "exploratory_hypothesis",
  claim_stage: "exploratory",
  evidence_boundary:
    "Filtered stochastic velvet-pink texture with amplitude modulation; exploratory acoustic comfort carrier without clinical claims.",
};

/** Claim-firewall metadata for Neo-Riemannian 5-limit Just-Intonation Tonnetz harmony beds. */
export const TONNETZ_HARMONY_GOVERNANCE: TuningGovernanceProfile = {
  profile_id: "tonnetz_5limit_ji",
  title: "Neo-Riemannian 5-Limit Just-Intonation Tonnetz Harmony",
  reference_hz: 440,
  default_root_hz: 220,
  claim_origin: "experimental_lab",
  claim_intended_use: "exploratory_hypothesis",
  claim_stage: "exploratory",
  evidence_boundary:
    "Procedural Neo-Riemannian (P, L, R, N, S) 5-limit Just-Intonation harmony bed anchored to a bounded tonic lattice (zero 81/80 syntonic-comma drift); exploratory acoustic comfort layer without clinical claims.",
};

/** Primitive Neo-Riemannian Tonnetz involution identifiers. */
export type TonnetzTransform = "P" | "L" | "R" | "N" | "S";

/** Triad coordinate on the 12-tone Neo-Riemannian Tonnetz. */
export interface TonnetzTriad {
  /** Root pitch class in `0..11` (`0` = tonic). */
  readonly rootPc: number;
  /** Triad quality (`major` or `minor`). */
  readonly mode: "major" | "minor";
}

/** Canonical 12-pitch-class 5-limit Just-Intonation lattice anchored to tonic `1/1` (zero comma drift). */
export const CANONICAL_5LIMIT_RATIOS: readonly (readonly [number, number])[] = [
  [1, 1],
  [16, 15],
  [9, 8],
  [6, 5],
  [5, 4],
  [4, 3],
  [45, 32],
  [3, 2],
  [8, 5],
  [5, 3],
  [9, 5],
  [15, 8],
];

/** Apply one exact Neo-Riemannian involution (`P`, `L`, `R`, `N`, `S`) to a triad. */
export function applyTonnetzTransform(triad: TonnetzTriad, transform: TonnetzTransform): TonnetzTriad {
  const r = ((triad.rootPc % 12) + 12) % 12;
  const isMajor = triad.mode === "major";
  const nextMode: "major" | "minor" = isMajor ? "minor" : "major";
  if (transform === "P") return { rootPc: r, mode: nextMode };
  if (transform === "L") return { rootPc: (r + (isMajor ? 4 : 8)) % 12, mode: nextMode };
  if (transform === "R") return { rootPc: (r + (isMajor ? 9 : 3)) % 12, mode: nextMode };
  if (transform === "N") return { rootPc: (r + (isMajor ? 5 : 7)) % 12, mode: nextMode };
  return { rootPc: (r + (isMajor ? 1 : 11)) % 12, mode: nextMode };
}

function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const r = x % y;
    x = y;
    y = r;
  }
  return x;
}

function foldReducedFraction(num: number, den: number): readonly [number, number] {
  const n = num;
  let d = den;
  while (n >= 2 * d) d *= 2;
  const g = gcdInt(n, d);
  return [n / g, d / g];
}

/**
 * Return the three root-anchored 5-limit Just-Intonation frequency ratios in `[1, 2)`
 * matching Rust `TriadState::five_limit_ratios`: the chord root is anchored strictly on
 * `CANONICAL_5LIMIT_RATIOS` (zero cumulative tonic drift) and the third (`5/4` major,
 * `6/5` minor) and fifth (`3/2`) are tuned pure relative to that root.
 */
export function triadFiveLimitRatios(triad: TonnetzTriad): readonly [number, number, number] {
  const r = ((triad.rootPc % 12) + 12) % 12;
  const [rn, rd] = CANONICAL_5LIMIT_RATIOS[r];
  const [tn, td] = triad.mode === "major" ? [5, 4] : [6, 5];
  const [thirdN, thirdD] = foldReducedFraction(rn * tn, rd * td);
  const [fifthN, fifthD] = foldReducedFraction(rn * 3, rd * 2);
  return [rn / rd, thirdN / thirdD, fifthN / fifthD];
}

/** Descriptor of one three-voice chord ratio template. */
export interface ChordVoicingSpec {
  /** Human-readable chord ratio label. */
  readonly label: string;
  /** Three carrier-frequency multipliers relative to `rootHz`. */
  readonly ratios: readonly [number, number, number];
  /** Three dichotic beat multipliers relative to `beatHz`. */
  readonly beatMultipliers: readonly [number, number, number];
}

/** Stereo PCM channel pair produced by functional carrier synthesis. */
export interface StereoBufferPair {
  /** Front-left float32 PCM samples. */
  left: Float32Array;
  /** Front-right float32 PCM samples. */
  right: Float32Array;
}

/** Three-voice ratio and beat-multiplier templates matching Rust and Python. */
export const CHORD_VOICINGS: Readonly<Record<ChordVoicingId, ChordVoicingSpec>> = {
  major_just: {
    label: "Just Major Triad (4 : 5 : 6)",
    ratios: [1, 1.25, 1.5],
    beatMultipliers: [1, 1, 1],
  },
  minor_just: {
    label: "Just Minor Triad (10 : 12 : 15)",
    ratios: [1, 1.2, 1.5],
    beatMultipliers: [1, 1, 1],
  },
  perfect_fifth_octave: {
    label: "Open Fifth & Octave (2 : 3 : 4)",
    ratios: [1, 1.5, 2],
    beatMultipliers: [1, 1, 1],
  },
  golden_phi: {
    label: "Golden Ratio Lattice (1 : sqrt(phi) : phi)",
    ratios: [1, Math.sqrt(PHI), PHI],
    beatMultipliers: [1, 1, 1],
  },
  schumann_modes: {
    label: "Schumann Modal Stack (7.83 / 14.3 / 20.8 Hz)",
    ratios: [1, 1.5, 2],
    beatMultipliers: [1, 14.3 / 7.83, 20.8 / 7.83],
  },
};

/** Synthesis parameters for narrowband `1/f^alpha` velvet-pink carriers. */
export interface VelvetPinkParams {
  /** Output sample clock in hertz (`8,000..=192,000`). */
  sampleRateHz?: number;
  /** Requested stereo frame count (`1..=2,000,000`). */
  numSamples?: number;
  /** Power-law spectral exponent `alpha` in `[0.0, 2.0]`. */
  alpha?: number;
  /** Resonant bandpass centre frequency in hertz (`40.0..=8,000.0`). */
  centerHz?: number;
  /** Resonant bandpass quality factor `Q` in `[0.5, 24.0]`. */
  qFactor?: number;
  /** Mean velvet impulse density in impulses per second (`100.0..=8,000.0`). */
  velvetDensityHz?: number;
  /** Velvet-to-continuous excitation blend in `[0.0, 1.0]`. */
  velvetMix?: number;
  /** Phase-locked neural envelope modulation frequency in hertz (`0.1..=100.0`). */
  modulationHz?: number;
  /** Raised-cosine envelope modulation depth in `[0.0, 1.0]`. */
  modulationDepth?: number;
  /** Interaural envelope phase offset in radians (`[-pi, pi]`). */
  interauralPhaseOffsetRad?: number;
  /** Target pre-master RMS amplitude scale in `(0.0, 1.0]`. */
  amplitude?: number;
  /** Deterministic Mulberry32 PRNG seed. */
  seed?: number;
}

/** Synthesis parameters for chord-voiced dichotic binaural triads. */
export interface HarmonicTriadParams {
  /** Output sample clock in hertz (`8,000..=192,000`). */
  sampleRateHz?: number;
  /** Requested stereo frame count (`1..=2,000,000`). */
  numSamples?: number;
  /** Claim-governed tuning anchor identifier. */
  tuning?: TuningProfileId;
  /** Three-voice harmonic ratio template identifier. */
  voicing?: ChordVoicingId;
  /** Optional explicit root carrier in hertz (`55.0..=1,600.0`). */
  rootHz?: number;
  /** Dichotic beat frequency in hertz (`0.1..=100.0`). */
  beatHz?: number;
  /** Optional secondary amplitude-modulation depth in `[0.0, 1.0]`. */
  envelopeDepth?: number;
  /** Target peak-normalised pre-master amplitude in `(0.0, 1.0]`. */
  amplitude?: number;
}

/** Stereo `-16 LUFS` / `-1 dBTP` linear mastering summary. */
export interface LoudnessMasterResult {
  /** Normalised front-left PCM samples. */
  left: Float32Array;
  /** Normalised front-right PCM samples. */
  right: Float32Array;
  /** Measured loudness prior to gain application, in LUFS. */
  inputLufs: number;
  /** Resulting loudness after linear gain application, in LUFS. */
  outputLufs: number;
  /** Resulting 4x-oversampled true peak in dBTP. */
  outputTruePeakDbtp: number;
  /** Linear scalar gain in decibels applied identically to both channels. */
  appliedGainDb: number;
  /** True when the `-1 dBTP` ceiling restricted full makeup to `targetLufs`. */
  ceilingClamped: boolean;
  /** True when BS.1770 400 ms gating was active. */
  gated: boolean;
}

/** Server WAV render response with decoded mastering and claim headers. */
export interface ServerFunctionalCarrierRender {
  /** Stereo RIFF/WAVE binary payload. */
  blob: Blob;
  /** Server-reported integrated loudness in LUFS. */
  integratedLufs: number;
  /** Server-reported 4x true peak in dBTP. */
  truePeakDbtp: number;
  /** Server-reported uncalibrated nominal `LAeq` in dBA, or `null` if silent. */
  estimatedLaeqDba: number | null;
  /** Server-verified non-clinical claim stage (`cultural` or `exploratory`). */
  claimStage: NonClinicalClaimStage;
}

/** Synthesize a stereo narrowband `1/f^alpha` velvet-pink envelope carrier. */
export function generateVelvetPinkCarrier(
  params: VelvetPinkParams = {},
): StereoBufferPair {
  const sampleRateHz = params.sampleRateHz ?? 48_000;
  const numSamples = params.numSamples ?? 48_000;
  const alpha = params.alpha ?? 1;
  const centerHz = params.centerHz ?? 220;
  const qFactor = params.qFactor ?? 4;
  const velvetDensityHz = params.velvetDensityHz ?? 1800;
  const velvetMix = params.velvetMix ?? 0.35;
  const modulationHz = params.modulationHz ?? 10;
  const modulationDepth = params.modulationDepth ?? 0.65;
  const interauralPhaseOffsetRad = params.interauralPhaseOffsetRad ?? 0;
  const amplitude = params.amplitude ?? 0.35;
  const seed = params.seed ?? 0x5f3759df;

  validateVelvetParams({
    sampleRateHz,
    numSamples,
    alpha,
    centerHz,
    qFactor,
    velvetDensityHz,
    velvetMix,
    modulationHz,
    modulationDepth,
    interauralPhaseOffsetRad,
    amplitude,
    seed,
  });

  const seedL = seed >>> 0;
  const seedR = (seedL ^ 0x9e3779b9) >>> 0;
  return {
    left: renderVelvetChannel(
      sampleRateHz,
      numSamples,
      alpha,
      centerHz,
      qFactor,
      velvetDensityHz,
      velvetMix,
      modulationHz,
      modulationDepth,
      0,
      amplitude,
      seedL,
    ),
    right: renderVelvetChannel(
      sampleRateHz,
      numSamples,
      alpha,
      centerHz,
      qFactor,
      velvetDensityHz,
      velvetMix,
      modulationHz,
      modulationDepth,
      interauralPhaseOffsetRad,
      amplitude,
      seedR,
    ),
  };
}

/** Synthesize a three-voice harmonic chord-voiced dichotic binaural triad. */
export function generateHarmonicTriad(
  params: HarmonicTriadParams = {},
): StereoBufferPair {
  const sampleRateHz = params.sampleRateHz ?? 48_000;
  const numSamples = params.numSamples ?? 48_000;
  const tuning = params.tuning ?? "standard_440";
  const voicing = params.voicing ?? "major_just";
  const profile = TUNING_PROFILES[tuning];
  if (!profile) throw new Error(`unsupported_tuning_profile:${String(tuning)}`);
  const voicingSpec = CHORD_VOICINGS[voicing];
  if (!voicingSpec) throw new Error(`unsupported_chord_voicing:${String(voicing)}`);

  const rootHz = params.rootHz ?? profile.default_root_hz;
  const beatHz = params.beatHz ?? 7.83;
  const envelopeDepth = params.envelopeDepth ?? 0;
  const amplitude = params.amplitude ?? 0.45;

  validateTriadParams(sampleRateHz, numSamples, rootHz, voicing, beatHz, envelopeDepth, amplitude);

  const voiceFreqs = voicingSpec.ratios.map((r) => rootHz * r);
  const voiceBeats = voicingSpec.beatMultipliers.map((bm) => beatHz * bm);
  const isoGains = relativeLoudnessGains(voiceFreqs);
  const gainSum = Math.max(1e-12, isoGains[0] + isoGains[1] + isoGains[2]);
  const weights = [isoGains[0] / gainSum, isoGains[1] / gainSum, isoGains[2] / gainSum];

  const invSr = 1 / sampleRateHz;
  const fadeSamples = Math.min(Math.round(0.02 * sampleRateHz), Math.floor(numSamples / 4));
  const leftRaw = new Float64Array(numSamples);
  const rightRaw = new Float64Array(numSamples);
  const tau = 2 * Math.PI;
  let peak = 0;

  for (let n = 0; n < numSamples; n += 1) {
    const t = n * invSr;
    let lSum = 0;
    let rSum = 0;
    for (let v = 0; v < 3; v += 1) {
      const phi0 = v * GOLDEN_ANGLE;
      lSum += weights[v] * Math.sin(phi0 + tau * (voiceFreqs[v] - 0.5 * voiceBeats[v]) * t);
      rSum += weights[v] * Math.sin(phi0 + tau * (voiceFreqs[v] + 0.5 * voiceBeats[v]) * t);
    }
    const env =
      envelopeDepth > 0
        ? 1 - envelopeDepth + envelopeDepth * 0.5 * (1 - Math.cos(tau * beatHz * t))
        : 1;
    const edge = edgeEnvelope(n, numSamples, fadeSamples);
    const lVal = lSum * env * edge;
    const rVal = rSum * env * edge;
    const absMax = Math.max(Math.abs(lVal), Math.abs(rVal));
    if (absMax > peak) peak = absMax;
    leftRaw[n] = lVal;
    rightRaw[n] = rVal;
  }

  // The triad's first voice starts at a non-zero golden-angle phase, so the peak is positive; the
  // floor only keeps the division finite and still bounds every sample by `amplitude`.
  const scale = amplitude / Math.max(peak, 1e-12);
  const left = new Float32Array(numSamples);
  const right = new Float32Array(numSamples);
  for (let n = 0; n < numSamples; n += 1) {
    left[n] = leftRaw[n] * scale;
    right[n] = rightRaw[n] * scale;
  }
  return { left, right };
}

/** Apply linear scalar `-16 LUFS` / `-1 dBTP` stereo loudness normalisation. */
export function normaliseLufsDbtp(
  left: Float32Array,
  right: Float32Array,
  sampleRateHz = 48_000,
  targetLufs = DEFAULT_TARGET_LUFS,
  ceilingDbtp = DEFAULT_CEILING_DBTP,
): LoudnessMasterResult {
  if (sampleRateHz !== 44_100 && sampleRateHz !== 48_000) {
    throw new Error("loudness normalisation requires 44100 or 48000 Hz");
  }
  if (left.length === 0 || left.length !== right.length) {
    throw new Error("left and right channels must be non-empty and equal length");
  }
  for (let i = 0; i < left.length; i += 1) {
    if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) {
      throw new Error("samples must be finite");
    }
  }
  if (!Number.isFinite(targetLufs) || targetLufs < -36 || targetLufs > -6) {
    throw new Error("targetLufs must lie in -36.0..=-6.0");
  }
  if (!Number.isFinite(ceilingDbtp) || ceilingDbtp < -12 || ceilingDbtp > -0.1) {
    throw new Error("ceilingDbtp must lie in -12.0..=-0.1");
  }

  const { lufs: inputLufs, gated } = measureBs1770Loudness(left, right, sampleRateHz);
  const tpLinear = Math.max(truePeakLinear(left), truePeakLinear(right));
  if (inputLufs === null || tpLinear <= 0) {
    throw new Error("cannot normalise silent audio");
  }

  const desiredGain = 10 ** ((targetLufs - inputLufs) / 20);
  const maxTpGain = 10 ** (ceilingDbtp / 20) / tpLinear;
  const ceilingClamped = maxTpGain < desiredGain;
  const gain = Math.min(desiredGain, maxTpGain, MAX_LINEAR_MAKEUP_GAIN);
  const appliedGainDb = 20 * Math.log10(gain);

  const outLeft = new Float32Array(left.length);
  const outRight = new Float32Array(right.length);
  for (let i = 0; i < left.length; i += 1) {
    outLeft[i] = left[i] * gain;
    outRight[i] = right[i] * gain;
  }
  const outTp = Math.max(truePeakLinear(outLeft), truePeakLinear(outRight));
  const outMeasure = measureBs1770Loudness(outLeft, outRight, sampleRateHz);
  let outputLufs = inputLufs + appliedGainDb;
  /* v8 ignore else -- @preserve the loudest 400 ms block of a mastered signal stays above the −70 LUFS
     absolute gate (a single-sample block held at the −1 dBTP ceiling measures about −45 LUFS), so the
     measured value is always present; the shifted input loudness only keeps the type total. */
  if (outMeasure.lufs !== null) outputLufs = outMeasure.lufs;
  return {
    left: outLeft,
    right: outRight,
    inputLufs,
    outputLufs,
    outputTruePeakDbtp: 20 * Math.log10(Math.max(outTp, 1e-18)),
    appliedGainDb,
    ceilingClamped,
    gated,
  };
}

/** Fetch the server-governed functional carrier catalogue. */
export async function fetchFunctionalCarrierCatalogue(
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const response = await authenticatedFetch("/api/v1/audio/functional-carriers/catalogue", {
    method: "GET",
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error(`Functional carrier catalogue unavailable (HTTP ${response.status}).`);
  }
  return (await response.json()) as Record<string, unknown>;
}

/** Render a mastered 24-bit stereo WAV via the authenticated server endpoint. */
export async function renderServerFunctionalCarrierWav(
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<ServerFunctionalCarrierRender> {
  const response = await authenticatedFetch("/api/v1/audio/functional-carriers/render", {
    method: "POST",
    body: JSON.stringify(payload),
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error(`Functional carrier render failed (HTTP ${response.status}).`);
  }
  const blob = await response.blob();
  const integratedLufs = Number(response.headers.get("X-Fluctara-Integrated-LUFS") ?? "-16");
  const truePeakDbtp = Number(response.headers.get("X-Fluctara-True-Peak-dBTP") ?? "-1");
  const laeqHeader = response.headers.get("X-Fluctara-LAeq-dBA");
  const parsedLaeq = laeqHeader && laeqHeader !== "silent" ? Number(laeqHeader) : null;
  const stageHeader = response.headers.get("X-Fluctara-Claim-Stage");
  const claimStage: NonClinicalClaimStage = stageHeader === "cultural" ? "cultural" : "exploratory";
  return {
    blob,
    integratedLufs,
    truePeakDbtp,
    estimatedLaeqDba: parsedLaeq !== null && Number.isFinite(parsedLaeq) ? parsedLaeq : null,
    claimStage,
  };
}

/** Query the server analytical `LEX,8h` dose endpoint for multi-hour projections. */
export async function projectServerAcousticDose(
  estimatedLaeqDba: number,
  elapsedSeconds: number,
  signal?: AbortSignal,
): Promise<AcousticDoseSnapshot> {
  const response = await authenticatedFetch("/api/v1/audio/functional-carriers/dose", {
    method: "POST",
    body: JSON.stringify({
      estimated_laeq_dba: estimatedLaeqDba,
      elapsed_seconds: elapsedSeconds,
    }),
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error(`Acoustic dose projection failed (HTTP ${response.status}).`);
  }
  return (await response.json()) as AcousticDoseSnapshot;
}

function mulberry32Next(state: { value: number }): number {
  state.value = (state.value + 0x6d2b79f5) >>> 0;
  let z = state.value;
  z = Math.imul(z ^ (z >>> 15), z | 1) >>> 0;
  const prod = Math.imul(z ^ (z >>> 7), z | 61) >>> 0;
  z = (z ^ ((z + prod) >>> 0)) >>> 0;
  return (z ^ (z >>> 14)) >>> 0;
}

function kasdinArCoeffs(alpha: number): Float64Array {
  const coeffs = new Float64Array(KASDIN_ORDER);
  let prev = 1;
  let radiusPow = 1;
  for (let idx = 0; idx < KASDIN_ORDER; idx += 1) {
    const k = idx + 1;
    prev = ((k - 1 - 0.5 * alpha) * prev) / k;
    radiusPow *= KASDIN_POLE_RADIUS;
    coeffs[idx] = prev * radiusPow;
  }
  return coeffs;
}

function edgeEnvelope(index: number, total: number, fadeSamples: number): number {
  if (fadeSamples <= 0) return 1;
  if (index < fadeSamples) {
    return 0.5 * (1 - Math.cos((Math.PI * index) / fadeSamples));
  }
  if (index + fadeSamples >= total) {
    const rem = total - 1 - index;
    return 0.5 * (1 - Math.cos((Math.PI * rem) / fadeSamples));
  }
  return 1;
}

function renderVelvetChannel(
  sampleRateHz: number,
  numSamples: number,
  alpha: number,
  centerHz: number,
  qFactor: number,
  velvetDensityHz: number,
  velvetMix: number,
  modulationHz: number,
  modulationDepth: number,
  phaseOffset: number,
  amplitude: number,
  seed: number,
): Float32Array {
  const whiteRng = { value: (seed ^ 0xa5a55a5a) >>> 0 };
  const velvetRng = { value: (seed ^ 0x3c6ef35f) >>> 0 };
  const ar = kasdinArCoeffs(alpha);
  const arHist = new Float64Array(KASDIN_ORDER);

  const omega = (2 * Math.PI * centerHz) / sampleRateHz;
  const bpAlpha = Math.sin(omega) / (2 * qFactor);
  const a0 = 1 + bpAlpha;
  const b0 = bpAlpha / a0;
  const b2 = -bpAlpha / a0;
  const a1 = (-2 * Math.cos(omega)) / a0;
  const a2 = (1 - bpAlpha) / a0;
  let z1 = 0;
  let z2 = 0;

  const grid = Math.max(1, Math.round(sampleRateHz / velvetDensityHz));
  const velvetScale = Math.sqrt(grid);
  const whiteScale = Math.sqrt(3);
  const fadeSamples = Math.min(Math.round(0.02 * sampleRateHz), Math.floor(numSamples / 4));
  const raw = new Float64Array(numSamples);
  let sumSq = 0;
  let cellOffset = 0;
  let cellSign = 1;

  for (let n = 0; n < numSamples; n += 1) {
    const inCell = n % grid;
    if (inCell === 0) {
      const uPos = mulberry32Next(velvetRng) / 4_294_967_296;
      const signBits = mulberry32Next(velvetRng);
      cellOffset = Math.min(Math.round(uPos * Math.max(0, grid - 1)), grid - 1);
      cellSign = (signBits & 1) === 0 ? velvetScale : -velvetScale;
    }
    const velvetSample = inCell === cellOffset ? cellSign : 0;
    const whiteSample = (2 * (mulberry32Next(whiteRng) / 4_294_967_296) - 1) * whiteScale;
    const excitation = (1 - velvetMix) * whiteSample + velvetMix * velvetSample;

    let frac = excitation;
    for (let k = 0; k < KASDIN_ORDER; k += 1) frac -= ar[k] * arHist[k];
    arHist.copyWithin(1, 0, KASDIN_ORDER - 1);
    arHist[0] = frac;

    const shaped = b0 * frac + z1;
    z1 = -a1 * shaped + z2;
    z2 = b2 * frac - a2 * shaped;
    sumSq += shaped * shaped;
    raw[n] = shaped;
  }

  const rms = Math.max(1e-12, Math.sqrt(sumSq / numSamples));
  const norm = amplitude / rms;
  const invSr = 1 / sampleRateHz;
  const tau = 2 * Math.PI;
  const out = new Float32Array(numSamples);
  for (let n = 0; n < numSamples; n += 1) {
    const t = n * invSr;
    const env =
      1 -
      modulationDepth +
      modulationDepth * 0.5 * (1 - Math.cos(tau * modulationHz * t + phaseOffset));
    const edge = edgeEnvelope(n, numSamples, fadeSamples);
    out[n] = Math.min(0.9999, Math.max(-0.9999, raw[n] * norm * env * edge));
  }
  return out;
}

function iso226CompensationDb(frequencyHz: number): number {
  const clamped = Math.min(
    ISO226_40_PHON[ISO226_40_PHON.length - 1][0],
    Math.max(ISO226_40_PHON[0][0], frequencyHz),
  );
  let lower = 0;
  for (let i = 0; i < ISO226_40_PHON.length - 1; i += 1) {
    if (ISO226_40_PHON[i][0] <= clamped && clamped <= ISO226_40_PHON[i + 1][0]) {
      lower = i;
      break;
    }
  }
  const [f0, spl0] = ISO226_40_PHON[lower];
  const [f1, spl1] = ISO226_40_PHON[lower + 1];
  return spl0 + ((clamped - f0) / (f1 - f0)) * (spl1 - spl0) - 40;
}

function relativeLoudnessGains(frequenciesHz: readonly number[]): number[] {
  const gains = frequenciesHz.map((f) =>
    Math.min(3, Math.max(0.1, 10 ** (iso226CompensationDb(f) / 20))),
  );
  // Every gain is clamped to at least 0.1, so the loudest is positive for any voiced chord.
  const loudest = Math.max(...gains);
  return gains.map((g) => g / loudest);
}

function validateVelvetParams(p: Required<VelvetPinkParams>): void {
  if (!Number.isInteger(p.sampleRateHz) || p.sampleRateHz < 8_000 || p.sampleRateHz > 192_000) {
    throw new Error("sampleRateHz must lie in 8000..=192000");
  }
  if (!Number.isInteger(p.numSamples) || p.numSamples < 1 || p.numSamples > MAX_FUNCTIONAL_SAMPLES) {
    throw new Error("numSamples must lie in 1..=2000000");
  }
  if (!Number.isFinite(p.alpha) || p.alpha < 0 || p.alpha > 2) {
    throw new Error("alpha must lie in 0.0..=2.0");
  }
  const maxCenter = Math.min(8_000, 0.45 * p.sampleRateHz);
  if (!Number.isFinite(p.centerHz) || p.centerHz < 40 || p.centerHz > maxCenter) {
    throw new Error("centerHz must lie in 40.0..=min(8000.0, 0.45 * sampleRateHz)");
  }
  if (!Number.isFinite(p.qFactor) || p.qFactor < 0.5 || p.qFactor > 24) {
    throw new Error("qFactor must lie in 0.5..=24.0");
  }
  if (
    !Number.isFinite(p.velvetDensityHz) ||
    p.velvetDensityHz < 100 ||
    p.velvetDensityHz > Math.min(8_000, p.sampleRateHz)
  ) {
    throw new Error("velvetDensityHz must lie in 100.0..=min(8000.0, sampleRateHz)");
  }
  if (!Number.isFinite(p.velvetMix) || p.velvetMix < 0 || p.velvetMix > 1) {
    throw new Error("velvetMix must lie in 0.0..=1.0");
  }
  if (!Number.isFinite(p.modulationHz) || p.modulationHz < 0.1 || p.modulationHz > 100) {
    throw new Error("modulationHz must lie in 0.1..=100.0");
  }
  if (!Number.isFinite(p.modulationDepth) || p.modulationDepth < 0 || p.modulationDepth > 1) {
    throw new Error("modulationDepth must lie in 0.0..=1.0");
  }
  if (
    !Number.isFinite(p.interauralPhaseOffsetRad) ||
    p.interauralPhaseOffsetRad < -Math.PI ||
    p.interauralPhaseOffsetRad > Math.PI
  ) {
    throw new Error("interauralPhaseOffsetRad must lie in -pi..=pi");
  }
  if (!Number.isFinite(p.amplitude) || p.amplitude <= 0 || p.amplitude > 1) {
    throw new Error("amplitude must lie in (0.0, 1.0]");
  }
  if (!Number.isSafeInteger(p.seed) || p.seed < 0) {
    throw new Error("seed must be a non-negative safe integer");
  }
}

function validateTriadParams(
  sampleRateHz: number,
  numSamples: number,
  rootHz: number,
  voicing: ChordVoicingId,
  beatHz: number,
  envelopeDepth: number,
  amplitude: number,
): void {
  if (!Number.isInteger(sampleRateHz) || sampleRateHz < 8_000 || sampleRateHz > 192_000) {
    throw new Error("sampleRateHz must lie in 8000..=192000");
  }
  if (!Number.isInteger(numSamples) || numSamples < 1 || numSamples > MAX_FUNCTIONAL_SAMPLES) {
    throw new Error("numSamples must lie in 1..=2000000");
  }
  if (!Number.isFinite(rootHz) || rootHz < 55 || rootHz > 1600) {
    throw new Error("rootHz must lie in 55.0..=1600.0");
  }
  if (!Number.isFinite(beatHz) || beatHz < 0.1 || beatHz > 100) {
    throw new Error("beatHz must lie in 0.1..=100.0");
  }
  if (!Number.isFinite(envelopeDepth) || envelopeDepth < 0 || envelopeDepth > 1) {
    throw new Error("envelopeDepth must lie in 0.0..=1.0");
  }
  if (!Number.isFinite(amplitude) || amplitude <= 0 || amplitude > 1) {
    throw new Error("amplitude must lie in (0.0, 1.0]");
  }
  const nyquist = 0.5 * sampleRateHz;
  const spec = CHORD_VOICINGS[voicing];
  for (let i = 0; i < 3; i += 1) {
    if (rootHz * spec.ratios[i] - 0.5 * beatHz * spec.beatMultipliers[i] < 20) {
      throw new Error("harmonic triad lower voice falls below 20 Hz");
    }
    if (rootHz * spec.ratios[i] + 0.5 * beatHz * spec.beatMultipliers[i] >= nyquist * 0.8) {
      throw new Error("harmonic triad voice frequency approaches or exceeds Nyquist");
    }
  }
}

function filterBs1770Channel(samples: Float32Array, sampleRateHz: number): Float64Array {
  const f0 = 1681.974450955533;
  const gainDb = 3.999843853973347;
  const q0 = 0.7071752369554196;
  const k0 = Math.tan((Math.PI * f0) / sampleRateHz);
  const vh = 10 ** (gainDb / 20);
  const vb = vh ** 0.4996667741545416;
  const d0 = 1 + k0 / q0 + k0 * k0;
  const pb0 = (vh + (vb * k0) / q0 + k0 * k0) / d0;
  const pb1 = (2 * (k0 * k0 - vh)) / d0;
  const pb2 = (vh - (vb * k0) / q0 + k0 * k0) / d0;
  const pa1 = (2 * (k0 * k0 - 1)) / d0;
  const pa2 = (1 - k0 / q0 + k0 * k0) / d0;

  const f1 = 38.13547087602444;
  const q1 = 0.5003270373238773;
  const k1 = Math.tan((Math.PI * f1) / sampleRateHz);
  const d1 = 1 + k1 / q1 + k1 * k1;
  const hb0 = 1 / d1;
  const hb1 = -2 / d1;
  const hb2 = 1 / d1;
  const ha1 = (2 * (k1 * k1 - 1)) / d1;
  const ha2 = (1 - k1 / q1 + k1 * k1) / d1;

  let z01 = 0;
  let z02 = 0;
  let z11 = 0;
  let z12 = 0;
  const out = new Float64Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const x = samples[i];
    const y0 = pb0 * x + z01;
    z01 = pb1 * x - pa1 * y0 + z02;
    z02 = pb2 * x - pa2 * y0;
    const y1 = hb0 * y0 + z11;
    z11 = hb1 * y0 - ha1 * y1 + z12;
    z12 = hb2 * y0 - ha2 * y1;
    out[i] = y1;
  }
  return out;
}

function measureBs1770Loudness(
  left: Float32Array,
  right: Float32Array,
  sampleRateHz: number,
): { lufs: number | null; gated: boolean } {
  const wl = filterBs1770Channel(left, sampleRateHz);
  const wr = filterBs1770Channel(right, sampleRateHz);
  const power = new Float64Array(left.length);
  let totalPower = 0;
  for (let i = 0; i < left.length; i += 1) {
    const p = wl[i] * wl[i] + wr[i] * wr[i];
    power[i] = p;
    totalPower += p;
  }
  const block = Math.max(1, Math.round(0.4 * sampleRateHz));
  const hop = Math.max(1, Math.round(0.1 * sampleRateHz));
  if (power.length >= block) {
    const csum = new Float64Array(power.length + 1);
    for (let i = 0; i < power.length; i += 1) csum[i + 1] = csum[i] + power[i];
    const absGated: number[] = [];
    for (let start = 0; start <= power.length - block; start += hop) {
      const energy = (csum[start + block] - csum[start]) / block;
      if (energy > 0 && -0.691 + 10 * Math.log10(energy) >= -70) {
        absGated.push(energy);
      }
    }
    if (absGated.length > 0) {
      const meanAbs = absGated.reduce((a, b) => a + b, 0) / absGated.length;
      const relGate = -0.691 + 10 * Math.log10(meanAbs) - 10;
      const gated = absGated.filter((e) => -0.691 + 10 * Math.log10(e) >= relGate);
      const meanGated = gated.reduce((a, b) => a + b, 0) / gated.length;
      return { lufs: -0.691 + 10 * Math.log10(meanGated), gated: true };
    }
  }
  const meanPower = totalPower / power.length;
  return meanPower > 0
    ? { lufs: -0.691 + 10 * Math.log10(meanPower), gated: false }
    : { lufs: null, gated: false };
}

function truePeakLinear(samples: Float32Array): number {
  const n = samples.length;
  let peak = 0;
  for (let i = 0; i < n; i += 1) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
  }
  const headEnd = Math.min(11, n + 11);
  for (let frame = 0; frame < headEnd; frame += 1) {
    for (let p = 0; p < 4; p += 1) {
      const phase = TRUE_PEAK_FIR[p];
      let sum = 0;
      for (let tap = 0; tap < 12; tap += 1) {
        const idx = frame - tap;
        if (idx >= 0 && idx < n) sum += phase[tap] * samples[idx];
      }
      const abs = Math.abs(sum);
      if (abs > peak) peak = abs;
    }
  }
  for (let p = 0; p < 4; p += 1) {
    const [c0, c1, c2, c3, c4, c5, c6, c7, c8, c9, c10, c11] = TRUE_PEAK_FIR[p];
    for (let frame = 11; frame < n; frame += 1) {
      const sum =
        c0 * samples[frame] +
        c1 * samples[frame - 1] +
        c2 * samples[frame - 2] +
        c3 * samples[frame - 3] +
        c4 * samples[frame - 4] +
        c5 * samples[frame - 5] +
        c6 * samples[frame - 6] +
        c7 * samples[frame - 7] +
        c8 * samples[frame - 8] +
        c9 * samples[frame - 9] +
        c10 * samples[frame - 10] +
        c11 * samples[frame - 11];
      const abs = Math.abs(sum);
      if (abs > peak) peak = abs;
    }
  }
  const tailStart = Math.max(11, n);
  const limit = n + 11;
  for (let frame = tailStart; frame < limit; frame += 1) {
    for (let p = 0; p < 4; p += 1) {
      const phase = TRUE_PEAK_FIR[p];
      let sum = 0;
      // Tail frames start at max(11, n) and taps stop at 11, so `frame - tap` is never negative.
      for (let tap = frame - n + 1; tap < 12; tap += 1) {
        sum += phase[tap] * samples[frame - tap];
      }
      const abs = Math.abs(sum);
      if (abs > peak) peak = abs;
    }
  }
  return peak;
}
