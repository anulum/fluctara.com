// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frame-aligned browser carrier and ambient sum verification
import { fetchAmbientChunk } from "../../src/lib/ambient/api";
import type { AmbientRequest, AmbientSource } from "../../src/lib/ambient/contracts";
import { createAmbientStream } from "../../src/lib/ambient/stream";
import { CHANNEL_ROUTE_VERSION } from "../../src/lib/channel-route";
import { applyRouteGraph, cleanupRouteGraph, createRouteGraph, holdAudioParam } from "../../src/lib/session-output";
import type { BinauralScene, IsochronicScene } from "../../src/lib/session-plans";
import { createTonalStreamSource } from "../../src/lib/tonal-stream";

interface Fixture {
  request: AmbientRequest;
  source: AmbientSource;
}

async function captureMix(fixture: Fixture, body: BinauralScene | IsochronicScene, pan: number, bedDb: number) {
  const { header, pcm } = await fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal);
  const context = new OfflineAudioContext(6, 4096, header.sample_rate_hz);
  const capture = context.createChannelMerger(6);
  capture.connect(context.destination);
  // Each lane has the production master→stereo-route topology; only the sink is six-channel.
  const lanes = Array.from({ length: 3 }, (_, index) => {
    const master = context.createGain();
    master.channelCount = 2;
    master.channelCountMode = "explicit";
    const route = createRouteGraph(context);
    const split = context.createChannelSplitter(2);
    master.connect(route.splitter);
    route.merger.connect(split);
    split.connect(capture, 0, index * 2);
    split.connect(capture, 1, index * 2 + 1);
    applyRouteGraph(route, { version: CHANNEL_ROUTE_VERSION, mode: "stereo-identity", pan: 0 }, 0, 0);
    return { master, route, split };
  });
  const carrierBus = context.createGain();
  carrierBus.connect(lanes[0].master);
  carrierBus.connect(lanes[2].master);
  const carrier = await createTonalStreamSource(context, body, { leftRad: 0.7, rightRad: 1.1, pulseRad: 0.3 });
  carrier.connect(carrierBus);
  if (!carrier.start) throw new Error("Tonal carrier must support frame-anchored start");
  carrier.start(128 / context.sampleRate);
  const ambient = await createAmbientStream(context);
  const bed = context.createGain();
  bed.gain.value = 10 ** (bedDb / 20);
  ambient.connect(bed);
  bed.connect(lanes[1].master);
  bed.connect(lanes[2].master);
  const ready = context.suspend(0);
  const rendering = context.startRendering();
  await ready;
  ambient.port.postMessage({ type: "reset", generation: 1, startFrame: header.start_frame, endFrame: header.start_frame + pcm.length });
  ambient.port.postMessage({ type: "chunk", generation: 1, startFrame: header.start_frame, pcm }, [pcm.buffer]);
  ambient.port.postMessage({ type: "arm", generation: 1, contextFrame: 128, contentFrame: header.start_frame });
  await new Promise((resolve) => setTimeout(resolve, 50));
  const change = context.suspend(0.01);
  await context.resume();
  await change;
  for (const lane of lanes) {
    applyRouteGraph(lane.route, { version: CHANNEL_ROUTE_VERSION, mode: "stereo-identity", pan }, context.currentTime, 0.02);
    holdAudioParam(lane.master.gain, context.currentTime);
    lane.master.gain.linearRampToValueAtTime(0.6, context.currentTime + 0.02);
  }
  await context.resume();
  const rendered = await rendering;
  let maxError = 0;
  const carrierEnergy = [0, 0];
  const bedEnergy = [0, 0];
  let finite = true;
  let silenceBeforeAnchor = true;
  let bedEnded = true;
  for (let channel = 0; channel < 2; channel++) {
    const reference = rendered.getChannelData(channel);
    const background = rendered.getChannelData(channel + 2);
    const composite = rendered.getChannelData(channel + 4);
    for (let frame = 0; frame < rendered.length; frame++) {
      maxError = Math.max(maxError, Math.abs(composite[frame] - background[frame] - reference[frame]));
      carrierEnergy[channel] += reference[frame] ** 2;
      bedEnergy[channel] += background[frame] ** 2;
      finite &&= Number.isFinite(reference[frame]) && Number.isFinite(background[frame]) && Number.isFinite(composite[frame]);
      if (frame < 128) silenceBeforeAnchor &&= reference[frame] === 0 && background[frame] === 0 && composite[frame] === 0;
      if (frame >= 128 + header.frame_count) bedEnded &&= background[frame] === 0 && composite[frame] === reference[frame];
    }
  }
  carrier.stop();
  carrier.disconnect();
  carrierBus.disconnect();
  ambient.disconnect();
  ambient.port.close();
  bed.disconnect();
  for (const lane of lanes) {
    lane.master.disconnect();
    cleanupRouteGraph(lane.route);
    lane.split.disconnect();
  }
  capture.disconnect();
  return {
    kind: header.kind, rate: header.sample_rate_hz, body, pan, bedDb,
    startFrame: header.start_frame, frames: header.frame_count, pcmSha256: header.pcm_sha256,
    maxError, carrierEnergy, bedEnergy, finite, silenceBeforeAnchor, bedEnded,
    passed: finite && silenceBeforeAnchor && bedEnded && maxError <= 2e-6 &&
      carrierEnergy.every((energy) => energy > 0) && bedEnergy.every((energy) => energy > 0),
  };
}

/** Measure browser summation, not permitted bed levels or full-session qualification. */
export async function captureCarrierMix() {
  const fixtures: Fixture[] = await (await fetch("/fixtures")).json();
  const results = [];
  for (const fixture of fixtures) {
    for (const body of [
      { type: "binaural", carrierHz: 400, beatHz: 10, amplitude: 0.2 },
      { type: "isochronic", carrierHz: 137.3, pulseHz: 7.5, amplitude: 0.35, dutyCycle: 0.37 },
    ] satisfies (BinauralScene | IsochronicScene)[]) {
      for (const pan of [-0.95, 0, 0.95]) {
        for (const bedDb of [-36, -12]) results.push(await captureMix(fixture, body, pan, bedDb));
      }
    }
  }
  return results;
}
