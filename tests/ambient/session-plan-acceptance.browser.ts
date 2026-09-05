// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real player-window repeatability, routing and seek acceptance
import { captureSessionPlan } from "./session-plan.browser";
import { createSessionPlayer } from "../../src/lib/session-player";
import { scene, type SessionPlan } from "../../src/lib/session-plans";
import { CHANNEL_ROUTE_VERSION } from "../../src/lib/channel-route";

/** Exercise real player graphs; comparison after seek excludes its authored entry ramp. */
export async function verifySessionPlanCapture() {
  const plan: SessionPlan = { id: "capture", name: "Capture", description: "", targetLayer: 0, loop: false, masterVolume: 0.7,
    scenes: [
      scene("first", "First", { type: "binaural", carrierHz: 237.25, beatHz: 1.6, amplitude: 0.31 }, { durationMs: 1000, transitionInMs: 100 }),
      scene("second", "Second", { type: "isochronic", carrierHz: 731.5, pulseHz: 1.6, amplitude: 0.27, dutyCycle: 0.63 }, { durationMs: 1500, transitionInMs: 250 }),
    ] };
  const results = [];
  for (const rate of [44100, 48000] as const) {
    const frames = rate * 2.5;
    const first = await captureSessionPlan(plan, rate, frames);
    const repeat = await captureSessionPlan(plan, rate, frames);
    const sought = await captureSessionPlan(plan, rate, rate, 1100);
    const routed = await captureSessionPlan({ ...plan, outputRoute: { version: CHANNEL_ROUTE_VERSION, mode: "stereo-identity", pan: 0.5 } }, rate, frames);
    const a = new Float32Array(first.pcm), b = new Float32Array(repeat.pcm);
    const s = new Float32Array(sought.pcm), r = new Float32Array(routed.pcm);
    let repeatError = 0, seekSteadyError = 0, routeError = 0;
    const energy = [0, 0];
    for (let channel = 0; channel < 2; channel++) {
      for (let frame = 0; frame < frames; frame++) {
        const index = channel * frames + frame;
        repeatError = Math.max(repeatError, Math.abs(a[index] - b[index]));
        routeError = Math.max(routeError, Math.abs(r[index] - a[index] * (channel === 0 ? Math.cos(Math.PI / 4) : 1)));
        energy[channel] += a[index] ** 2;
      }
      // Preserve the complete seek PCM; steady comparison starts after the 250-ms scene crossfade.
      for (let frame = Math.ceil(rate * 0.16); frame < rate; frame++) {
        seekSteadyError = Math.max(seekSteadyError, Math.abs(s[channel * rate + frame] - a[channel * frames + Math.round(1.1 * rate) + frame]));
      }
    }
    const passed = repeatError <= 2e-6 && seekSteadyError <= 2e-6 && routeError <= 2e-6 && energy.every((value) => value > 0);
    results.push({ rate, repeatError, seekSteadyError, routeError, energy, passed,
      first: first.metadata, seek: sought.metadata, routed: routed.metadata });
    if (!passed) throw new Error(`Player-window acceptance failed: ${JSON.stringify({ rate, repeatError, seekSteadyError, routeError, energy })}`);
  }
  let rejected = 0;
  for (const frames of [0, -1, 0.5, 48000 * 40 + 1, Number.NaN]) {
    try { await captureSessionPlan(plan, 48000, frames); } catch { rejected++; }
  }
  const context = new AudioContext();
  const foreign = new AudioContext();
  const output = foreign.createGain();
  const player = createSessionPlayer(plan, { contextFactory: () => context, outputNode: output });
  let foreignOutputRefused = false;
  try { await player.start(); } catch (error) {
    foreignOutputRefused = error instanceof Error && error.message === "session output must belong to the player audio context";
  } finally {
    player.dispose();
    output.disconnect();
    if (context.state !== "closed") await context.close();
    await foreign.close();
  }
  if (rejected !== 5 || !foreignOutputRefused) throw new Error("Player capture refusal failed");
  return { results, rejected, foreignOutputRefused, passed: true };
}
