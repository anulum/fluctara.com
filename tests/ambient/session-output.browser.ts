// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real stereo graph and gain-ramp browser acceptance
import { applyRouteGraph, cleanupRouteGraph, createRouteGraph } from "../../src/lib/session-output";
import { CHANNEL_ROUTE_VERSION, channelRouteMatrix } from "../../src/lib/channel-route";

/** Render both channel routes and pan limits with native and legacy gain holds. */
export async function captureSessionOutput() {
  const results = [];
  for (const rate of [44100, 48000]) {
    for (const mode of ["stereo-identity", "mono-dual"] as const) {
      for (const pan of [-0.95, 0, 0.95]) {
        for (const legacy of [false, true]) {
          const context = new OfflineAudioContext(2, 4096, rate);
          const graph = createRouteGraph(context);
          const source = context.createBufferSource();
          source.buffer = context.createBuffer(2, 4096, rate);
          source.buffer.getChannelData(0).fill(0.25);
          source.buffer.getChannelData(1).fill(-0.5);
          source.connect(graph.splitter);
          graph.merger.connect(context.destination);
          const route = { version: CHANNEL_ROUTE_VERSION, mode, pan };
          const initial = channelRouteMatrix({ ...route, pan: 0 });
          const target = channelRouteMatrix(route);
          applyRouteGraph(graph, { ...route, pan: 0 }, 0, 0);
          if (legacy) {
            for (const gain of graph.crosspoints) {
              Object.defineProperty(gain.gain, "cancelAndHoldAtTime", { value: undefined });
            }
          }
          source.start(0);
          const suspended = context.suspend(0.01);
          const rendering = context.startRendering();
          await suspended;
          const rampAt = context.currentTime;
          applyRouteGraph(graph, route, rampAt, 0.02);
          const interrupted = context.suspend(0.02);
          await context.resume();
          await interrupted;
          const reverseAt = context.currentTime;
          applyRouteGraph(graph, { ...route, pan: 0 }, reverseAt, 0.02);
          await context.resume();
          const rendered = await rendering;
          let maxError = 0;
          let finite = true;
          for (let channel = 0; channel < 2; channel++) {
            const output = rendered.getChannelData(channel);
            for (let frame = 0; frame < output.length; frame++) {
              const progress = Math.min(1, Math.max(0, (frame / rate - rampAt) / 0.02));
              const before = initial[channel][0] * 0.25 - initial[channel][1] * 0.5;
              const after = target[channel][0] * 0.25 - target[channel][1] * 0.5;
              // AudioParam.value at suspension is the last rendered sample, not the next frame.
              const held = before + (after - before) * Math.min(1, (reverseAt - 1 / rate - rampAt) / 0.02);
              const reverse = Math.min(1, Math.max(0, (frame / rate - reverseAt) / 0.02));
              const expected = frame / rate < reverseAt ? before + (after - before) * progress : held + (before - held) * reverse;
              maxError = Math.max(maxError, Math.abs(output[frame] - expected));
              finite &&= Number.isFinite(output[frame]);
            }
          }
          cleanupRouteGraph(graph);
          source.disconnect();
          results.push({ rate, mode, pan, legacy, maxError, finite, passed: finite && maxError < 1e-6 });
        }
      }
    }
  }
  cleanupRouteGraph(null);
  return results;
}
Object.assign(window, { captureSessionOutput });
