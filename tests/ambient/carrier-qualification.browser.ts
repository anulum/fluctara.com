// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual browser carrier input for native interval qualification
import type { BinauralScene, IsochronicScene } from "../../src/lib/session-plans";
import { createTonalStreamSource } from "../../src/lib/tonal-stream";

/** Capture two seconds before output routing; no physical audio or native tone substitution. */
export async function captureQualificationCarrier(rate: 44100 | 48000, mode: "binaural" | "isochronic") {
  const frames = 2 * rate;
  const context = new OfflineAudioContext(2, frames, rate);
  const body: BinauralScene | IsochronicScene = mode === "binaural"
    ? { type: "binaural", carrierHz: 400, beatHz: 10, amplitude: 0.2 }
    : { type: "isochronic", carrierHz: 400, pulseHz: 10, amplitude: 0.2, dutyCycle: 0.37 };
  const source = await createTonalStreamSource(context, body, { leftRad: 0.7, rightRad: 1.1, pulseRad: 0.3 });
  source.connect(context.destination);
  if (!source.start) throw new Error("Tonal source must support frame-anchored start");
  source.start(0);
  const rendered = await context.startRendering();
  source.stop();
  source.disconnect();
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
    request: {
      schema_version: "fluctara.ambient-qualification-request.v1",
      source_id: "procedural-gentle-rain", source_version: "1.0.0",
      sample_rate_hz: rate, start_frame: 12345, frame_count: frames,
      request_id: `browser-${mode}-${rate}`, playback_epoch: 0, selection_revision: 0,
      carrier_pcm_sha256: carrierHash, carrier_kind: mode, carrier_hz: 400,
      secondary_carrier_hz: mode === "binaural" ? 410 : null,
      modulation_hz: mode === "isochronic" ? 10 : null, bed_gain_db: -36,
    },
  };
}
