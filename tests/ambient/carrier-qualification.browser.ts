// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual browser carrier input for native interval qualification
import type { BinauralScene, IsochronicScene } from "../../src/lib/session-plans";
import { validateScene } from "../../src/lib/session-plans";
import type { OscillatorPhase } from "../../src/lib/tonal-phase";
import { createTonalStreamSource } from "../../src/lib/tonal-stream";

/** Capture before routing; an explicit cycle frequency selects bounded v2 measurement. */
export async function captureQualificationCarrier(rate: 44100 | 48000, mode: "binaural" | "isochronic", cycleHz?: number) {
  const frequency = cycleHz ?? 10;
  if ((rate !== 44100 && rate !== 48000) || (mode !== "binaural" && mode !== "isochronic") ||
      !Number.isFinite(frequency) || frequency < 0.1 || frequency > 100) throw new Error("Invalid carrier capture parameters");
  const body: BinauralScene | IsochronicScene = mode === "binaural"
    ? { type: "binaural", carrierHz: 400, beatHz: frequency, amplitude: 0.2 }
    : { type: "isochronic", carrierHz: 400, pulseHz: frequency, amplitude: 0.2, dutyCycle: 0.37 };
  const capture = await captureQualificationScene(rate, body, { leftRad: 0.7, rightRad: 1.1, pulseRad: 0.3 });
  if (cycleHz === undefined) capture.request.schema_version = "fluctara.ambient-qualification-request.v1";
  return capture;
}

/** Measure a stationary custom scene, not a routed plan or a runtime permission. */
export async function captureQualificationScene(rate: 44100 | 48000, inputBody: BinauralScene | IsochronicScene, inputPhase: OscillatorPhase) {
  const body = { ...inputBody };
  const phase = { ...inputPhase };
  if ((rate !== 44100 && rate !== 48000) || (body.type !== "binaural" && body.type !== "isochronic") ||
      ![phase.leftRad, phase.rightRad, phase.pulseRad].every(Number.isFinite)) throw new Error("Invalid scene capture parameters");
  validateScene({ id: "measurement", label: "Carrier measurement", durationMs: 1, transitionInMs: 0, transitionCurve: "linear", body });
  const frequency = body.type === "binaural" ? body.beatHz : body.pulseHz;
  const frames = Math.ceil(Math.max(2, 4 / frequency) * rate);
  const context = new OfflineAudioContext(2, frames, rate);
  const source = await createTonalStreamSource(context, body, phase);
  let rendered: AudioBuffer;
  try {
    source.connect(context.destination);
    if (!source.start) throw new Error("Tonal source must support frame-anchored start");
    source.start(0);
    rendered = await context.startRendering();
  } finally {
    source.stop();
    source.disconnect();
  }
  const pcm = new ArrayBuffer(frames * 2 * 4);
  const bytes = new DataView(pcm);
  for (let channel = 0; channel < 2; channel++) {
    const samples = rendered.getChannelData(channel);
    if (!samples.every(Number.isFinite) || !samples.some((value) => value !== 0)) throw new Error("Invalid carrier capture");
    for (let frame = 0; frame < frames; frame++) bytes.setFloat32((channel * frames + frame) * 4, samples[frame], true);
  }
  const digest = await crypto.subtle.digest("SHA-256", pcm);
  const carrierHash = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
  return {
    pcm,
    metadata: { body, phase, sampleRateHz: rate, frameCount: frames, carrierPcmSha256: carrierHash },
    request: {
      schema_version: "fluctara.ambient-qualification-request.v2",
      source_id: "procedural-gentle-rain", source_version: "1.0.0",
      sample_rate_hz: rate, start_frame: 12345, frame_count: frames,
      request_id: `browser-${body.type}-${rate}`, playback_epoch: 0, selection_revision: 0,
      carrier_pcm_sha256: carrierHash, carrier_kind: body.type, carrier_hz: body.carrierHz,
      secondary_carrier_hz: body.type === "binaural" ? body.carrierHz + frequency : null,
      modulation_hz: body.type === "isochronic" ? frequency : null, bed_gain_db: -36,
    },
  };
}
