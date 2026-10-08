// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frame-relative volume and seek scheduling tests
import { expect, it, vi } from "vitest";
import { automateSceneSource, scheduleVolume, volumeAt, type VolumePoint } from "./studio-automation";

const points: readonly VolumePoint[] = [{ frame: 0, value: 1, rule: "step" }, { frame: 100, value: 0.5, rule: "linear" }, { frame: 200, value: 0.25, rule: "step" }];
it("evaluates arrival rules, exact boundaries and a constant outgoing tail", () => {
  expect([-1, 0, 50, 100, 150, 199, 200, 300].map(frame => volumeAt(points, frame))).toEqual([1, 1, 0.75, 0.5, 0.5, 0.5, 0.25, 0.25]);
});
it("reanchors an interrupted ramp on the audio clock rather than a UI timer", () => {
  const param = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() } as unknown as AudioParam;
  scheduleVolume(param, points, 1, 50, 100);
  expect(param.setValueAtTime).toHaveBeenNthCalledWith(1, 0.75, 1);
  expect(param.linearRampToValueAtTime).toHaveBeenCalledWith(0.5, 1.5);
  expect(param.setValueAtTime).toHaveBeenNthCalledWith(2, 0.25, 2.4999999999999996);
  scheduleVolume(param, points, 4, 250, 100);
  expect(param.setValueAtTime).toHaveBeenLastCalledWith(0.25, 4);
});
it("owns the additional multiplier and original voice lifecycle without altering source phase", () => {
  const gain = { connect: vi.fn(value => value), disconnect: vi.fn(), gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() } };
  const context = { sampleRate: 100, createGain: () => gain } as unknown as AudioContext;
  const source = { connect: vi.fn(value => value), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() };
  const output = {} as AudioNode;
  const wrapped = automateSceneSource(source, context, points, 500);
  expect(source.connect).toHaveBeenCalledWith(gain);
  expect(wrapped.connect(output)).toBe(output);
  wrapped.start?.(1); wrapped.stop(4); wrapped.disconnect();
  expect(source.start).toHaveBeenCalledWith(1); expect(source.stop).toHaveBeenCalledWith(4);
  expect(gain.gain.setValueAtTime).toHaveBeenCalledWith(0.75, 1);
  expect(source.disconnect).toHaveBeenCalledOnce(); expect(gain.disconnect).toHaveBeenCalledOnce();
  const withoutArm = automateSceneSource({ ...source, start: undefined }, context, points, 0);
  withoutArm.start?.(3); expect(gain.gain.setValueAtTime).toHaveBeenCalledWith(1, 3);
});
