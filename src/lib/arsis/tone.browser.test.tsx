// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Declared catalogue frequencies observed in actual native PCM
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { createSessionPlayer, type SessionPlayer } from "../session-player";
import { ArsisClient } from "./client";
import { tonePlan } from "./tone";

afterEach(cleanup);

it("observes declared gamma and fractional traditional frequencies in actual stereo worklet output", async () => {
  const account = await commands.selectCymaticsAccount(0);
  const catalogue = await new ArsisClient(account.id).catalogue(new AbortController().signal);
  for (const name of ["gamma_40hz_cognitive", "schumann_grounding"]) {
    const protocol = catalogue.protocols.find((value) => value.protocol_name === name)!;
    const context = new AudioContext(); const split = context.createChannelSplitter(2);
    const muted = context.createGain(); muted.gain.value = 0; muted.connect(context.destination);
    const analysers = [context.createAnalyser(), context.createAnalyser()];
    for (let index = 0; index < 2; index += 1) {
      analysers[index].fftSize = 32768; analysers[index].smoothingTimeConstant = 0;
      split.connect(analysers[index], index); analysers[index].connect(muted);
    }
    let engine: SessionPlayer | null = null; let ready = false; let failed: unknown = null;
    const view = render(<button onClick={() => {
      engine = createSessionPlayer(tonePlan(protocol, 1, "binaural"), { contextFactory: () => context, outputNode: split });
      void engine.start().then(() => { ready = true; }).catch((error: unknown) => { failed = error; });
    }}>Observe {name}</button>);
    try {
      await page.getByRole("button", { name: `Observe ${name}` }).click();
      await expect.poll(() => ready || failed !== null).toBe(true); expect(failed).toBeNull();
      const peak = (analyser: AnalyserNode) => {
        const bins = new Float32Array(analyser.frequencyBinCount); analyser.getFloatFrequencyData(bins);
        let maximum = -Infinity; let index = 0;
        for (let bin = 0; bin < bins.length; bin += 1) {
          const frequency = bin * context.sampleRate / analyser.fftSize;
          if (frequency >= 100 && frequency <= 400 && bins[bin] > maximum) { maximum = bins[bin]; index = bin; }
        }
        return { frequency: index * context.sampleRate / analyser.fftSize, magnitude: maximum };
      };
      await expect.poll(() => peak(analysers[0]).magnitude).toBeGreaterThan(-80);
      await expect.poll(() => peak(analysers[1]).magnitude).toBeGreaterThan(-80);
      const left = peak(analysers[0]); const right = peak(analysers[1]);
      const resolution = context.sampleRate / analysers[0].fftSize;
      expect(Math.abs(left.frequency - 200)).toBeLessThan(resolution);
      expect(Math.abs(right.frequency - (200 + protocol.frequency_hz))).toBeLessThan(resolution);
      expect(Math.abs(right.frequency - left.frequency - protocol.frequency_hz)).toBeLessThan(resolution * 2);
    } finally {
      (engine as SessionPlayer | null)?.dispose(); view.unmount(); split.disconnect(); muted.disconnect();
      if (context.state !== "closed") await context.close();
    }
  }
});
