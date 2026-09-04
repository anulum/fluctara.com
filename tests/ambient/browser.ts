// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real browser native-packet to worklet capture
import { fetchAmbientChunk } from "../../src/lib/ambient/api";
import { createAmbientStream } from "../../src/lib/ambient/stream";
import type { AmbientRequest, AmbientSource } from "../../src/lib/ambient/contracts";

/** Capture the full seven-source/rate matrix without physical sound output. */
export async function captureAmbientPackets() {
  const fixtures: { request: AmbientRequest; source: AmbientSource }[] = await (await fetch("/fixtures")).json();
  const results = [];
  for (const fixture of fixtures) {
    const { header, pcm } = await fetchAmbientChunk(fixture.request, fixture.source, new AbortController().signal);
    const context = new OfflineAudioContext(1, 4096, header.sample_rate_hz);
    const node = await createAmbientStream(context);
    const reports: unknown[] = [];
    node.port.onmessage = ({ data }) => reports.push(data);
    node.connect(context.destination);
    const original = pcm.slice();
    const suspended = context.suspend(0);
    const rendering = context.startRendering();
    await suspended;
    node.port.postMessage({ type: "reset", generation: 1, startFrame: header.start_frame, endFrame: header.start_frame + pcm.length });
    node.port.postMessage({ type: "chunk", generation: 1, startFrame: header.start_frame, pcm }, [pcm.buffer]);
    node.port.postMessage({ type: "arm", generation: 1, contextFrame: 128, contentFrame: header.start_frame });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await context.resume();
    const output = (await rendering).getChannelData(0);
    let maxError = 0;
    let energy = 0;
    const ramp = Math.round(header.sample_rate_hz * 0.02);
    for (let frame = 0; frame < original.length; frame++) {
      const expected = original[frame] * Math.min(1, (frame + 1) / ramp) * Math.min(1, (original.length - frame - 1) / ramp);
      maxError = Math.max(maxError, Math.abs(output[128 + frame] - expected));
      energy += output[128 + frame] ** 2;
    }
    const passed = maxError < 1e-7 && energy > 0 && output.every(Number.isFinite) &&
      output.slice(0, 128).every((value) => value === 0) &&
      output.slice(128 + original.length).every((value) => value === 0) && pcm.byteLength === 0;
    results.push({ kind: header.kind, rate: header.sample_rate_hz, maxError, energy, passed, reports });
    node.disconnect();
    node.port.close();
  }
  return results;
}

Object.assign(window, { captureAmbientPackets });
