// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Ambient shared-context load lifecycle tests
import { afterEach, expect, it, vi } from "vitest";
import { createAmbientStream, prepareAmbientStream } from "./stream";

const integrity = vi.hoisted(() => ({ verifyRuntimeModule: vi.fn(async (path: string) => path) }));
vi.mock("../module-integrity", () => integrity);
afterEach(() => vi.unstubAllGlobals());

it("shares module loading and removes a failed promise for real retry", async () => {
  const addModule = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
  const context = { sampleRate: 48000, audioWorklet: { addModule } } as unknown as BaseAudioContext;
  await Promise.all([expect(prepareAmbientStream(context)).rejects.toThrow("offline"),
    expect(prepareAmbientStream(context)).rejects.toThrow("offline")]);
  await Promise.all([prepareAmbientStream(context), prepareAmbientStream(context)]);
  expect(addModule).toHaveBeenCalledTimes(2);
  const node = vi.fn(function () {});
  vi.stubGlobal("AudioWorkletNode", node);
  await createAmbientStream(context);
  expect(addModule).toHaveBeenCalledTimes(2);
  expect(node).toHaveBeenCalledWith(context, "fluctara-ambient-stream-v1", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
});
it("verifies the worklet before registering it and registers nothing it refuses", async () => {
  const addModule = vi.fn().mockResolvedValue(undefined);
  const context = { sampleRate: 44100, audioWorklet: { addModule } } as unknown as BaseAudioContext;
  integrity.verifyRuntimeModule.mockRejectedValueOnce(new Error("integrity refused"));
  await expect(prepareAmbientStream(context)).rejects.toThrow("integrity refused");
  expect(integrity.verifyRuntimeModule).toHaveBeenCalledWith("/ambient-worklet.js");
  expect(addModule).not.toHaveBeenCalled();
});
it("refuses unsupported rates and missing worklets", async () => {
  await expect(prepareAmbientStream({ sampleRate: 96000 } as BaseAudioContext)).rejects.toThrow(/sample rate/);
  await expect(prepareAmbientStream({ sampleRate: 44100 } as BaseAudioContext)).rejects.toThrow(/AudioWorklet/);
});
