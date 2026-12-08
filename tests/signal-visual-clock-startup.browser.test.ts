// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native startup clock availability
import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { createStereoSignalObserver, type StereoSignalObserver, type StereoSignalSnapshot } from "../src/lib/visuals/signal-observer";

/** Owned native resources and the actual snapshot captured synchronously in the gesture. */
interface NativeStartup {
  /** Newly constructed native context, not a simulated clock. */
  context: AudioContext;
  /** Silent native source activated only after the startup observation. */
  source: ConstantSourceNode;
  /** Real analyser branch attached to that source. */
  observer: StereoSignalObserver;
  /** Native state at the initial observation, before yielding the gesture task. */
  state: AudioContextState;
  /** Actual analyser and output-mapping observation from that same task. */
  initial: StereoSignalSnapshot;
}

it("withholds an output mapping during real native startup and exposes it after rendering begins", async () => {
  const button = document.createElement("button"); button.textContent = "Observe native clock startup";
  let owned: NativeStartup | undefined, started = false;
  const startup = new Promise<NativeStartup>((resolve, reject) => {
    button.onclick = () => {
      let context: AudioContext | undefined;
      try {
        context = new AudioContext({ sampleRate: 44100, latencyHint: 0.5 });
        const source = context.createConstantSource(); source.offset.value = 0;
        const observer = createStereoSignalObserver(source, 512);
        owned = { context, source, observer, state: context.state, initial: observer.read() };
        resolve(owned);
      } catch (failure) { void context?.close(); reject(failure); }
    };
  });
  document.body.append(button);
  try {
    await page.getByRole("button", { name: button.textContent, exact: true }).click();
    const native = await startup; owned = native;
    expect(native.state).toBe("running");
    expect(native.initial.mappedHostTimeMs).toBeNull();
    native.source.connect(native.context.destination); native.source.start(); started = true;
    const { context, observer } = native;
    await expect.poll(() => context.getOutputTimestamp().performanceTime).toBeGreaterThan(0);
    await expect.poll(() => observer.read().mappedHostTimeMs).not.toBeNull();
    expect(Number.isFinite(observer.read().mappedHostTimeMs)).toBe(true);
  } finally {
    button.remove();
    if (owned) {
      owned.observer.dispose();
      if (started) owned.source.stop();
      owned.source.disconnect(); await owned.context.close();
    }
  }
});
