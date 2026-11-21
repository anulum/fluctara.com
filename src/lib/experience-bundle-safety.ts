// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser sensory-safety veto, claim-stage classification and WAV PCM digest verification

import type { ExperienceArchive } from "./experience-bundle-archive";
import type { ExperienceReceipt } from "./experience-bundle-content";
import type { ExperienceClaimClassification, ExperienceRights } from "./experience-bundle-rights";
import { experienceSha256 } from "./experience-bundle-wire";
import type { StudioVideoScene } from "./studio-export-video-contract";
import type { StudioDocument } from "./studio-projects";
import type { TimelineScene } from "./studio-timeline";

const MIN_SAFE_CARRIER_HZ = 20;
const MAX_SAFE_CARRIER_HZ = 20_000;
const NYQUIST_HEADROOM_RATIO = 0.8;
const MAX_SAFE_MODULATION_HZ = 100;
const MAX_SAFE_PRECLAMP_PEAK = 2;
const MAX_CLIPPED_SAMPLE_DENOMINATOR = 10;
const MAXIMUM_GENERAL_FLASH_HZ = 3;
const FLASH_WINDOW_NS = 1_000_000_000;
const MAXIMUM_FLASH_TRANSITIONS_PER_WINDOW = 6;

const UNVERIFIED_CLINICAL_CLAIM_RE =
  /\b(cures?|cured|curing|(?:treats?|treated|treating)\s+(?:insomnia|anxiety|depression|pain|tinnitus|adhd|ptsd|migraine|stress|seizures?|epilepsy|disease|disorder|illness|symptoms?)|diagnos(?:e|es|ed|is|tic)|clinically\s+proven|(?:medical|therapeutic|seizure)\s+treatment|prescribed\s+therapy|fda[\s-]+approved|antidepressant\s+replacement)\b/i;

/** Authored browser refusal when a bundle violates sensory safety, claim policy or WAV PCM integrity. */
export class ExperienceSafetyRefusal extends Error {
  /** Safe classification distinguishing modulation/claim refusal from PCM tampering. */
  readonly code: "safety" | "pcm";
  /** Construct a caller-safe refusal sentence without echoing uploaded text. */
  constructor(code: "safety" | "pcm") {
    super(
      code === "safety"
        ? "This experience file contains an unverified clinical claim or unsafe sensory modulation."
        : "This experience file's decoded WAV audio differs from its signed PCM receipt.",
    );
    this.code = code;
  }
}

/** Whether browser opening verified raw WAV PCM samples or signed container bytes only. */
export type ExperiencePcmVerificationState = "verified_wav_pcm" | "container_verified_only";

/** Resolved claim classification and human-readable label for a portable experience. */
export interface ExperienceClaimSummary {
  /** Effective claim classification (`"exploratory"` when omitted in original v1 archives). */
  readonly claimClassification: ExperienceClaimClassification;
  /** Human-readable claim-policy label shown in the local experience workspace. */
  readonly claimBadgeLabel: string;
}

/** Claim classification and local sensory/PCM verification result for an opened archive. */
export interface ExperienceSafetySummary extends ExperienceClaimSummary {
  /** Whether raw WAV PCM samples were locally hashed against `canonical_pcm_sha256`. */
  readonly pcmVerification: ExperiencePcmVerificationState;
}

/** Map an optional rights claim classification onto its effective category and UI badge text. */
export function describeExperienceClaimClassification(
  classification: ExperienceClaimClassification | undefined,
): ExperienceClaimSummary {
  const effective: ExperienceClaimClassification = classification ?? "exploratory";
  return {
    claimClassification: effective,
    claimBadgeLabel:
      effective === "cultural"
        ? "Cultural / contemplative sound art"
        : "Exploratory biofeedback / sound study",
  };
}

function numericParameter(
  parameters: Readonly<Record<string, unknown>>,
  key: string,
): number | null {
  const value = parameters[key];
  if (typeof value !== "number") return null;
  if (!Number.isFinite(value)) throw new ExperienceSafetyRefusal("safety");
  return value;
}

function screenAudiovisualCues(
  scenes: readonly StudioVideoScene[],
  sampleRateHz: number,
): void {
  if (scenes.length <= 1) return;
  const transitionsNs = scenes
    .slice(1)
    .map((cue) => Math.floor((cue.start_audio_frame * 1_000_000_000) / sampleRateHz));
  let left = 0;
  for (let right = 0; right < transitionsNs.length; right += 1) {
    while (transitionsNs[right] - transitionsNs[left] > FLASH_WINDOW_NS) left += 1;
    if (right - left + 1 > MAXIMUM_FLASH_TRANSITIONS_PER_WINDOW) {
      throw new ExperienceSafetyRefusal("safety");
    }
  }
}

function screenTimelineScene(scene: TimelineScene, maxCarrierHz: number): void {
  const { body } = scene;
  if (body.type === "binaural") {
    // Rendered tones match export_timeline._rates: left = carrier_hz, right = carrier_hz + beat_hz.
    if (
      body.carrier_hz < MIN_SAFE_CARRIER_HZ ||
      body.carrier_hz > maxCarrierHz ||
      body.beat_hz <= 0 ||
      body.beat_hz > MAX_SAFE_MODULATION_HZ ||
      body.carrier_hz + body.beat_hz > maxCarrierHz
    ) {
      throw new ExperienceSafetyRefusal("safety");
    }
  } else if (body.type === "isochronic") {
    if (
      body.carrier_hz < MIN_SAFE_CARRIER_HZ ||
      body.carrier_hz > maxCarrierHz ||
      body.pulse_hz <= 0 ||
      body.pulse_hz > MAX_SAFE_MODULATION_HZ
    ) {
      throw new ExperienceSafetyRefusal("safety");
    }
  } else if (body.type === "solfeggio") {
    if (
      body.frequency_hz < MIN_SAFE_CARRIER_HZ ||
      body.frequency_hz > Math.min(2_000, maxCarrierHz)
    ) {
      throw new ExperienceSafetyRefusal("safety");
    }
  }
}

/**
 * Evaluate local sensory-modulation bounds and claim-policy rules before opening or playing a bundle.
 *
 * Mirrors backend `evaluate_imported_experience_safety` across generator parameters, timeline scenes,
 * audiovisual scene-cue flash bounds, pre-clamp mastering observations and clinical-claim screening.
 * Audio-only `scene.volume` envelopes do not drive video luminance and are not screened as flashes.
 */
export function evaluateExperienceContentSafety(
  content: StudioDocument,
  receipt: ExperienceReceipt,
  rights: ExperienceRights,
): ExperienceClaimSummary {
  const claim = describeExperienceClaimClassification(rights.claim_classification);
  if (
    receipt.mastering.sample_peak > MAX_SAFE_PRECLAMP_PEAK ||
    receipt.mastering.clipped_samples * MAX_CLIPPED_SAMPLE_DENOMINATOR >
      receipt.frame_count * receipt.channels
  ) {
    throw new ExperienceSafetyRefusal("safety");
  }
  const maxCarrierHz = Math.min(
    MAX_SAFE_CARRIER_HZ,
    NYQUIST_HEADROOM_RATIO * (receipt.sample_rate_hz / 2),
  );
  if (content.schema_version === "fluctara.studio-project.v1") {
    if (UNVERIFIED_CLINICAL_CLAIM_RE.test(content.title)) {
      throw new ExperienceSafetyRefusal("safety");
    }
    const params = content.settings.parameters;
    for (const key of ["carrier_hz", "base_freq", "frequency_hz"]) {
      const carrier = numericParameter(params, key);
      if (carrier !== null && (carrier < MIN_SAFE_CARRIER_HZ || carrier > maxCarrierHz)) {
        throw new ExperienceSafetyRefusal("safety");
      }
    }
    for (const key of ["beat_hz", "pulse_hz"]) {
      const modHz = numericParameter(params, key);
      if (modHz !== null && (modHz <= 0 || modHz > MAX_SAFE_MODULATION_HZ)) {
        throw new ExperienceSafetyRefusal("safety");
      }
    }
    for (const key of ["flash_hz", "strobe_hz", "visual_hz"]) {
      const flashHz = numericParameter(params, key);
      if (flashHz !== null && flashHz > MAXIMUM_GENERAL_FLASH_HZ) {
        throw new ExperienceSafetyRefusal("safety");
      }
    }
    const amplitude = numericParameter(params, "amplitude");
    if (amplitude !== null && (amplitude <= 0 || amplitude > 1)) {
      throw new ExperienceSafetyRefusal("safety");
    }
  } else {
    const labels = [
      content.title,
      ...content.scenes.map((scene) => scene.label),
      ...content.markers.map((marker) => marker.label),
    ];
    if (labels.some((text) => UNVERIFIED_CLINICAL_CLAIM_RE.test(text))) {
      throw new ExperienceSafetyRefusal("safety");
    }
    for (const scene of content.scenes) {
      screenTimelineScene(scene, maxCarrierHz);
    }
  }
  if (receipt.settings.format === "audiovisual") {
    const fps =
      receipt.settings.video.frame_rate.numerator /
      receipt.settings.video.frame_rate.denominator;
    if (!(fps >= 1 && fps <= 60)) {
      throw new ExperienceSafetyRefusal("safety");
    }
    screenAudiovisualCues(receipt.settings.video.scenes, receipt.sample_rate_hz);
  }
  return claim;
}

/**
 * Verify a bundled WAV member's RIFF framing, PCM format and `data` SHA-256 against `receipt`.
 *
 * Returns `"verified_wav_pcm"` when `audio.wav` PCM samples match `receipt.canonical_pcm_sha256`,
 * `"container_verified_only"` for compressed `flac`/`mp3` formats, and unconditionally throws
 * {@link ExperienceSafetyRefusal} (`"pcm"`) on any malformed, non-RIFF or tampered WAV member.
 */
export async function verifyExperienceWavPcmSha256(
  audio: Blob,
  receipt: ExperienceReceipt,
  signal: AbortSignal,
): Promise<ExperiencePcmVerificationState> {
  signal.throwIfAborted();
  const format = receipt.settings.format;
  if (format !== "wav" && format !== "audiovisual") {
    return "container_verified_only";
  }
  if (audio.size < 44) throw new ExperienceSafetyRefusal("pcm");

  const raw = new Uint8Array(await audio.arrayBuffer());
  signal.throwIfAborted();
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const tag = (offset: number) =>
    String.fromCharCode(raw[offset], raw[offset + 1], raw[offset + 2], raw[offset + 3]);
  if (
    tag(0) !== "RIFF" ||
    tag(8) !== "WAVE" ||
    view.getUint32(4, true) + 8 !== raw.byteLength
  ) {
    throw new ExperienceSafetyRefusal("pcm");
  }

  const expectedFormatTag = receipt.master_bit_depth === 32 ? 3 : 1;
  const expectedBlockAlign = receipt.channels * (receipt.master_bit_depth / 8);
  const expectedByteRate = receipt.sample_rate_hz * expectedBlockAlign;
  const expectedDataBytes = receipt.frame_count * expectedBlockAlign;

  let cursor = 12;
  let fmtVerified = false;
  let pcmDigest: string | null = null;

  while (cursor < raw.byteLength) {
    if (cursor + 8 > raw.byteLength) throw new ExperienceSafetyRefusal("pcm");
    const chunkId = tag(cursor);
    const chunkSize = view.getUint32(cursor + 4, true);
    const bodyStart = cursor + 8;
    const bodyEnd = bodyStart + chunkSize;
    if (bodyEnd > raw.byteLength) throw new ExperienceSafetyRefusal("pcm");

    if (chunkId === "fmt ") {
      if (fmtVerified || chunkSize < 16) throw new ExperienceSafetyRefusal("pcm");
      if (
        view.getUint16(bodyStart, true) !== expectedFormatTag ||
        view.getUint16(bodyStart + 2, true) !== receipt.channels ||
        view.getUint32(bodyStart + 4, true) !== receipt.sample_rate_hz ||
        view.getUint32(bodyStart + 8, true) !== expectedByteRate ||
        view.getUint16(bodyStart + 12, true) !== expectedBlockAlign ||
        view.getUint16(bodyStart + 14, true) !== receipt.master_bit_depth
      ) {
        throw new ExperienceSafetyRefusal("pcm");
      }
      fmtVerified = true;
    } else if (chunkId === "data") {
      if (!fmtVerified || pcmDigest !== null || chunkSize !== expectedDataBytes) {
        throw new ExperienceSafetyRefusal("pcm");
      }
      pcmDigest = await experienceSha256(raw.slice(bodyStart, bodyEnd).buffer);
      signal.throwIfAborted();
    }
    cursor = bodyEnd + (chunkSize % 2 === 1 && bodyEnd < raw.byteLength ? 1 : 0);
  }

  if (pcmDigest === null || pcmDigest !== receipt.canonical_pcm_sha256) {
    throw new ExperienceSafetyRefusal("pcm");
  }
  return "verified_wav_pcm";
}

/** Run both local sensory-safety screening and WAV canonical PCM SHA-256 verification on `archive`. */
export async function inspectExperienceArchiveSafety(
  archive: ExperienceArchive,
  signal: AbortSignal,
): Promise<ExperienceSafetySummary> {
  const claim = evaluateExperienceContentSafety(archive.content, archive.receipt, archive.rights);
  const pcmVerification = await verifyExperienceWavPcmSha256(
    archive.audio,
    archive.receipt,
    signal,
  );
  return { ...claim, pcmVerification };
}
