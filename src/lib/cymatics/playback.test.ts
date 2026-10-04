// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual spectrum-to-study mapping and motion subscriptions
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { cymaticsApi } from "./client";
import { defaultControls, defaultStudy, type Study } from "./contracts";
import { followedControls, observePlaybackPolicy, playbackAllowed } from "./playback";

const frame: Extract<Study, { kind: "spectrum" }> = {
  kind: "spectrum", signal: Array.from({ length: 256 }, (_, i) => Math.sin(2 * Math.PI * 32 * i / 256)), frequencies: null, sample_rate: 256,
};
const signal = () => new AbortController().signal;
beforeAll(() => startRuntime(), 120_000);
afterAll(stopRuntime, 120_000);
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); delete document.documentElement.dataset.reduceMotion; });

it("uses actual supplied-signal spectrum for supported controls without inventing plate-mode or fluid semantics", async () => {
  const peak = await cymaticsApi.peak(frame, signal());
  expect(peak).toBe(32);
  for (const kind of ["chladni", "faraday", "spectrum"] as const) {
    const base = { ...defaultControls(), study: defaultStudy(kind), width: 32, height: 16 };
    const before = await cymaticsApi.render(base, signal());
    const next = followedControls(base, frame, peak);
    expect(next).not.toBeNull();
    const after = await cymaticsApi.render(next!, signal());
    if (kind === "spectrum") {
      expect(after.controls.study).toEqual(frame);
      expect(after.controls.study).not.toBe(frame);
    } else {
      expect(after.controls.study).toMatchObject({ kind, frequency: 32 });
      if (kind === "chladni") expect(after.controls.study).toMatchObject({ m: 3, n: 5 });
    }
    expect(base).toEqual(before.controls);
    expect(after.controls.width).toBe(32);
    expect(after.controls.height).toBe(16);
  }
});

it("preserves the last still on actual silence and leaves independent studies unmapped", async () => {
  const silent = { ...frame, signal: Array<number>(256).fill(0) };
  const peak = await cymaticsApi.peak(silent, signal());
  expect(peak).toBeNull();
  expect(followedControls(defaultControls(), silent, peak)).toBeNull();
  for (const kind of ["lissajous", "oscilloscope", "scpn"] as const) {
    expect(followedControls({ ...defaultControls(), study: defaultStudy(kind) }, frame, 32)).toBeNull();
  }
});

it("requires visible document, app permission and OS permission independently", () => {
  const motion = { matches: false };
  vi.stubGlobal("matchMedia", () => motion);
  expect(playbackAllowed()).toBe(true);
  document.documentElement.dataset.reduceMotion = "true";
  expect(playbackAllowed()).toBe(false);
  delete document.documentElement.dataset.reduceMotion;
  motion.matches = true;
  expect(playbackAllowed()).toBe(false);
  motion.matches = false;
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  expect(playbackAllowed()).toBe(false);
});

it("observes only relevant DOM/media events and releases every subscription", async () => {
  const motion = new EventTarget();
  vi.stubGlobal("matchMedia", () => motion);
  const changed = vi.fn();
  const unsubscribe = observePlaybackPolicy(changed);
  document.documentElement.dataset.reduceMotion = "true";
  await Promise.resolve();
  expect(changed).toHaveBeenCalledTimes(1);
  document.dispatchEvent(new Event("visibilitychange"));
  motion.dispatchEvent(new Event("change"));
  expect(changed).toHaveBeenCalledTimes(3);
  document.documentElement.dataset.unrelated = "test";
  await Promise.resolve();
  expect(changed).toHaveBeenCalledTimes(3);
  unsubscribe();
  delete document.documentElement.dataset.reduceMotion;
  document.dispatchEvent(new Event("visibilitychange"));
  motion.dispatchEvent(new Event("change"));
  await Promise.resolve();
  expect(changed).toHaveBeenCalledTimes(3);
  delete document.documentElement.dataset.unrelated;
});
