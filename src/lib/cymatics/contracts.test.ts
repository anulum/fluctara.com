// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Default study replay through actual HTTP and SQL
import { afterAll, beforeAll, expect, it } from "vitest";
import { actualJson, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { cymaticsApi, importImage, imageExport } from "./client";
import { defaultControls, defaultStudy, IMAGE_VERSION, KINDS, MODEL_VERSION, WORKSPACE_VERSION } from "./contracts";

beforeAll(() => startRuntime(), 120_000);
afterAll(stopRuntime, 120_000);
const signal = () => new AbortController().signal;

it.each(KINDS)("%s defaults are complete actual server controls and independently replayable", async (kind) => {
  const defaults = defaultStudy(kind);
  const request = { ...defaultControls(), study: defaults, width: 16, height: 8 };
  const wire = await actualJson("/api/v1/cymatics/images", JSON.stringify(request)) as Record<string, unknown>;
  expect(request.schema_version).toBe(IMAGE_VERSION);
  expect(wire.model_version).toBe(MODEL_VERSION);
  expect(wire.study).toEqual(defaults);
  const output = await cymaticsApi.render(request, signal());
  expect(importImage(imageExport(output))).toEqual(request);
  const saved = await cymaticsApi.save(request, signal());
  expect(saved.schema_version).toBe(WORKSPACE_VERSION);
  expect((await cymaticsApi.load(signal()))?.image).toEqual(request);
  await cymaticsApi.remove(signal());
});

it("caller edits do not alter future starting controls or the server's retained snapshot", async () => {
  const first = defaultControls();
  const retained = await cymaticsApi.save(first, signal());
  first.width = 8;
  if (first.study.kind !== "chladni") throw new Error("Unexpected starting study");
  first.study.m = 9;
  expect(defaultControls()).toEqual(retained.image);
  expect((await cymaticsApi.load(signal()))?.image).toEqual(retained.image);
  const tones = defaultStudy("spectrum");
  if (tones.kind !== "spectrum" || tones.frequencies === null) throw new Error("Unexpected starting spectrum");
  tones.frequencies[0] = 100;
  expect(defaultStudy("spectrum")).toMatchObject({ frequencies: [440] });
  await cymaticsApi.remove(signal());
});
