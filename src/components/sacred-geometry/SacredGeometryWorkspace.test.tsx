// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-backend Sacred Geometry workspace tests
import { readGeometryRate } from "@/lib/sacred-geometry/client";
import { admitFrame, geometryFor, admitGeometry } from "@/lib/sacred-geometry/frame";
import {
  loadSacredGeometry,
  admitModeColors,
  configureSacredGeometry,
  renderSacredAudio,
  activateSacredPetals,
  toggleSacredSession,
  syncSacredEntrainment,
  admitSelection,
  admitVisualRate,
} from "@/lib/sacred-geometry/client";
import { SacredGeometryWorkspace } from "./SacredGeometryWorkspace";
import { locks } from "node:worker_threads";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, afterAll, afterEach, it, expect } from "vitest";
import { startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import {
  relativeLuminanceBt709,
  saturatedRedRatio,
  srgbToLinearChannel,
} from "@/lib/cymatics/quadrature-field";
beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  await startRuntime();
});
afterAll(stopRuntime);
afterEach(cleanup);
it("checks every palette, pattern and actual WAV and rejects inaudible carriers", async () => {
  const { modes, patterns } = await loadSacredGeometry();
  await toggleSacredSession(true);
  try {
    for (const [i, mode] of modes.entries()) {
      const { modeColors } = await configureSacredGeometry(mode, patterns[i]);
      expect((await geometryFor(patterns[i], new AbortController().signal)).pattern).toBe(
        patterns[i],
      );
      for (const hex of Object.values(modeColors.isoluminant_colors)) {
        const [r, g, b] = [1, 3, 5].map((k) =>
          srgbToLinearChannel(parseInt(hex.slice(k, k + 2), 16) / 255),
        );
        expect(relativeLuminanceBt709([r, g, b])).toBeCloseTo(0.18, 2);
        expect(saturatedRedRatio([r, g, b])).toBeLessThanOrEqual(0.72);
      }
      expect(() =>
        admitModeColors({ ...modeColors, audible_signal: { carriers_hz: [19] } }),
      ).toThrow();
      const wav = await renderSacredAudio(mode, 0.5, 0.25);
      expect(wav.size).toBeGreaterThan(44000);
    }
    expect((await activateSacredPetals([1, 12])).activated_petals).toEqual([1, 12]);
    expect((await syncSacredEntrainment(40, 0.5)).visual_frequency).toBeLessThanOrEqual(3);
  } finally {
    await toggleSacredSession(false);
  }
});
it("withholds a frame when a single pixel violates display bounds", () => {
  const data = new Uint8ClampedArray(128 * 128 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([118, 118, 118, 255], i);
  const frame = { width: 128, height: 128, data } as ImageData;
  admitFrame(frame);
  for (const pixel of [
    [254, 0, 0, 255],
    [237, 0, 0, 255],
    [118, 118, 118, 0],
  ]) {
    data.set(pixel, 128);
    expect(() => admitFrame(frame)).toThrow();
  }
});

it("refuses altered carrier, palette and evidence contracts", async () => {
  const { modeColors } = await loadSacredGeometry();
  for (const damaged of [
    null,
    0,
    {},
    { audible_signal: { carriers_hz: [] } },
    { audible_signal: { carriers_hz: "unknown" } },
    ...[NaN, Infinity, "100"].map((hz) => ({ audible_signal: { carriers_hz: [hz] } })),
    ...[
      { evidence_class: "history" },
      { non_clinical_boundary: " " },
      { non_clinical_boundary: null },
      { target_luminance_y: null },
      { max_safe_red_ratio: "invalid" },
      { max_safe_red_ratio: 0.8 },
      { target_luminance_y: 0.5 },
      { isoluminant_colors: null },
      { isoluminant_colors: {} },
      { isoluminant_colors: { primary: "red" } },
    ].map((change) => ({ ...modeColors, ...change })),
  ]) {
    expect(() => admitModeColors(damaged)).toThrow();
  }
  expect(() => admitFrame({ width: 1, height: 128 } as ImageData)).toThrow();
  expect(() => admitFrame({ width: 128, height: 1 } as ImageData)).toThrow();
});

it("rejects mismatched geometry, incomplete petals and unbounded rates", async () => {
  const { modes, patterns, state, modeColors } = await loadSacredGeometry();
  expect(() => admitSelection(state, modeColors, [], patterns)).toThrow();
  expect(() => admitSelection(state, modeColors, modes, [])).toThrow();
  const other = modes.find((mode) => mode !== state.mode)!;
  expect(() => admitSelection(state, { ...modeColors, mode: other }, modes, patterns)).toThrow();
  for (const hz of [-1, 3.001, NaN]) expect(() => admitVisualRate(hz)).toThrow();
  expect(() => admitGeometry("thirteen_fold", { pattern: "thirteen_fold", points: [] })).toThrow();
  expect(() => admitGeometry("torus", { pattern: "flower_of_life", circles: [] })).toThrow();
});
it("rejects high-contrast spatial stripes before presentation", () => {
  const data = new Uint8ClampedArray(128 * 128 * 4);
  for (let i = 0; i < data.length; i += 4) {
    const v = i % 16 < 8 ? 255 : 0;
    data.set([v, v, v, 255], i);
  }
  expect(() => admitFrame({ width: 128, height: 128, data } as ImageData)).toThrow(
    "Spatial pattern refused",
  );
});

it("keeps the last valid visual rate on unrelated and malformed socket frames", () => {
  for (const text of ["bad", '{"type":"sync"}', '{"type":"state","sync_frequency":4}'])
    expect(readGeometryRate(text, 1)).toBe(1);
  expect(readGeometryRate('{"type":"state","sync_frequency":2}', 1)).toBe(2);
});

it("keeps saying why the image is missing while a live connection comes and goes", async () => {
  // This document has no graphics, so the workspace shows no image.
  render(<SacredGeometryWorkspace />);
  const withheld = /^The image was withheld\./;
  expect(await screen.findByText(withheld)).toHaveAttribute("role", "alert");
  fireEvent.click(await screen.findByRole("button", { name: "Connect live socket" }));
  expect(screen.getByText(withheld)).toBeVisible();
  expect(await screen.findByText(/^The live connection ended\./)).toHaveAttribute("role", "alert");
  expect(screen.getByText(withheld)).toBeVisible();
});
