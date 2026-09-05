// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual session scheduler, overlap, seek and output capture
import { createSessionPlayer, type SeekReceipt } from "../../src/lib/session-player";
import { validateScene, type SessionPlan } from "../../src/lib/session-plans";
import type { ChannelRouteReceipt } from "../../src/lib/channel-route";

interface CapturedWindow {
  start: number;
  frames: number;
  count: number;
  left: Float32Array;
  right: Float32Array;
}

/** Capture the real player's post-route output; seek windows include its seek ramp. */
export async function captureSessionPlan(inputPlan: SessionPlan, rate: 44100 | 48000, frames: number, seekMs?: number) {
  const plan = structuredClone(inputPlan);
  if ((rate !== 44100 && rate !== 48000) || !Number.isSafeInteger(frames) || frames < 1 || frames > rate * 40 ||
      (seekMs !== undefined && !Number.isFinite(seekMs))) throw new Error("Invalid player capture window");
  for (const scene of plan.scenes) {
    validateScene(scene);
    if (scene.body.type !== "binaural" && scene.body.type !== "isochronic") throw new Error("Capture requires binaural or isochronic scenes");
  }
  const context = new AudioContext({ sampleRate: rate });
  let sink: AudioWorkletNode | undefined;
  let player: ReturnType<typeof createSessionPlayer> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const routes: ChannelRouteReceipt[] = [];
  let seek: SeekReceipt | null = null;
  try {
    await context.audioWorklet.addModule("/plan-capture-worklet.js");
    sink = new AudioWorkletNode(context, "session-plan-capture", { channelCount: 2, channelCountMode: "explicit" });
    sink.connect(context.destination); // The capture processor never writes physical output samples.
    let armOnRoute = seekMs === undefined;
    const captured = new Promise<CapturedWindow>((resolve, reject) => {
      deadline = setTimeout(() => reject(new Error("Player capture timed out")), frames / rate * 1000 + 15000);
      sink!.port.onmessage = ({ data }: MessageEvent<CapturedWindow & { error?: string }>) => {
        if (data.error) reject(new Error(data.error));
        else resolve(data);
      };
    });
    // Attach rejection handling before asynchronous player preparation can fail.
    void captured.catch(() => undefined);
    player = createSessionPlayer(plan, {
      contextFactory: () => context,
      outputNode: sink,
      onRouteReceipt: (receipt) => {
        routes.push(receipt);
        if (armOnRoute) {
          sink!.port.postMessage({ start: receipt.appliedAtFrame, frames });
          armOnRoute = false;
        }
      },
    });
    await player.start();
    if (seekMs !== undefined) {
      await player.pause();
      armOnRoute = true;
      seek = await player.seek(seekMs);
      if (!seek) throw new Error("Capture seek was superseded");
      await player.resume();
    }
    const window = await captured;
    if (window.count !== frames || window.frames !== frames || window.left.length !== frames || window.right.length !== frames ||
        !window.left.every(Number.isFinite) || !window.right.every(Number.isFinite)) throw new Error("Incomplete player capture");
    const pcm = new ArrayBuffer(frames * 8);
    const view = new DataView(pcm);
    for (let frame = 0; frame < frames; frame++) {
      view.setFloat32(frame * 4, window.left[frame], true);
      view.setFloat32((frames + frame) * 4, window.right[frame], true);
    }
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", pcm)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    return { pcm, metadata: { schemaVersion: "fluctara.browser-plan-capture.v1", plan, rate, frames,
      contextStartFrame: window.start, seek, routes, pcmSha256: hash,
      boundary: "post_route_player_capture_not_ambient_qualification" } };
  } finally {
    clearTimeout(deadline);
    player?.dispose();
    sink?.disconnect();
    sink?.port.close();
    if (context.state !== "closed") await context.close();
  }
}
