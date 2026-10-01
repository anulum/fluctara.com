// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual cymatics catalogue provenance and admission
import { afterAll, beforeAll, expect, it } from "vitest";
import { actualJson, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { catalogue, PRESETS } from "./catalogue";
import { KINDS, MODEL_VERSION, PALETTES } from "./contracts";

interface Wire {
  schema_version: unknown;
  model_version: unknown;
  kinds: unknown;
  qualified_visual_output: unknown;
  preset_note: unknown;
  colours: { id: unknown; stops: unknown }[];
  presets: { id: unknown; frequency_hz: unknown; colour_scheme: unknown; category: unknown; basis: unknown }[];
  media: { id: unknown; availability: unknown; image_kind: unknown; explanation: unknown }[];
}
let actual: Wire;
beforeAll(async () => {
  await startRuntime();
  actual = await actualJson("/api/v1/cymatics/catalogue") as Wire;
}, 120_000);
afterAll(stopRuntime, 120_000);

it("preserves actual server selections, exact RGB stops and truthful medium availability", () => {
  const admitted = catalogue(actual);
  expect(actual.model_version).toBe(MODEL_VERSION);
  expect(actual.kinds).toEqual(KINDS);
  expect(admitted.presets.map(({ id, frequency_hz }) => [id, frequency_hz])).toEqual(Object.entries(PRESETS));
  expect(admitted.colours.map(({ id }) => id)).toEqual(PALETTES);
  expect(admitted.colours).toEqual(actual.colours);
  expect(admitted.media).toEqual(actual.media);
  expect(admitted.presets.filter(({ basis }) => basis === "cultural_tradition").map(({ id }) => id))
    .toEqual(["solfeggio_528", "solfeggio_396", "root_chakra", "heart_chakra", "third_eye"]);
  admitted.colours[0].stops[0][0] = 255;
  admitted.presets[0].frequency_hz = 100;
  admitted.media[0].explanation = "Changed locally";
  expect(catalogue(actual).colours).toEqual(actual.colours);
  expect(catalogue(actual).presets[0].frequency_hz).toBe(2.5);
  expect(catalogue(actual).media).toEqual(actual.media);
});

it.each([
  ["schema", (wire: Wire) => { wire.schema_version = "obsolete"; }],
  ["model", (wire: Wire) => { wire.model_version = "obsolete"; }],
  ["qualification", (wire: Wire) => { wire.qualified_visual_output = true; }],
  ["missing study", (wire: Wire) => { wire.kinds = KINDS.slice(1); }],
  ["empty note", (wire: Wire) => { wire.preset_note = ""; }],
  ["nontext note", (wire: Wire) => { wire.preset_note = null; }],
  ["missing colour", (wire: Wire) => { wire.colours.pop(); }],
  ["wrong colour ID", (wire: Wire) => { wire.colours[0].id = "invented"; }],
  ["absent stops", (wire: Wire) => { wire.colours[0].stops = null; }],
  ["one stop", (wire: Wire) => { wire.colours[0].stops = [[0, 0, 0]]; }],
  ["too many stops", (wire: Wire) => { wire.colours[0].stops = Array(6).fill([0, 0, 0]); }],
  ["absent RGB", (wire: Wire) => { wire.colours[0].stops = [null, [0, 0, 0]]; }],
  ["incomplete RGB", (wire: Wire) => { wire.colours[0].stops = [[0, 0], [0, 0, 0]]; }],
  ["out of range RGB", (wire: Wire) => { wire.colours[0].stops = [[256, 0, 0], [0, 0, 0]]; }],
  ["fractional RGB", (wire: Wire) => { wire.colours[0].stops = [[0.5, 0, 0], [0, 0, 0]]; }],
  ["missing preset", (wire: Wire) => { wire.presets.pop(); }],
  ["unknown preset", (wire: Wire) => { wire.presets[0].id = "invented"; }],
  ["reordered preset", (wire: Wire) => { [wire.presets[0], wire.presets[1]] = [wire.presets[1], wire.presets[0]]; }],
  ["changed Hz", (wire: Wire) => { wire.presets[0].frequency_hz = 7.83; }],
  ["unknown preset colour", (wire: Wire) => { wire.presets[0].colour_scheme = "invented"; }],
  ["unknown category", (wire: Wire) => { wire.presets[0].category = "measured"; }],
  ["unknown basis", (wire: Wire) => { wire.presets[0].basis = "measured"; }],
  ["contradictory basis", (wire: Wire) => { wire.presets[0].basis = "cultural_tradition"; }],
  ["missing medium", (wire: Wire) => { wire.media.pop(); }],
  ["renamed medium", (wire: Wire) => { wire.media[0].id = "liquid"; }],
  ["invented availability", (wire: Wire) => { wire.media[3].availability = "mathematical_study"; }],
  ["invented medium solver", (wire: Wire) => { wire.media[4].image_kind = "chladni"; }],
  ["empty explanation", (wire: Wire) => { wire.media[0].explanation = ""; }],
  ["nontext explanation", (wire: Wire) => { wire.media[0].explanation = null; }],
] as const)("refuses %s without losing the untouched actual catalogue", (_label, alter) => {
  const fault = structuredClone(actual);
  alter(fault);
  expect(() => catalogue(fault)).toThrow();
  expect(catalogue(actual).presets).toHaveLength(11);
});

it("refuses promoting a cultural selection to a brainwave example by changing both labels", () => {
  const fault = structuredClone(actual);
  fault.presets[5].category = "brainwave";
  fault.presets[5].basis = "frequency_example";
  expect(() => catalogue(fault)).toThrow("provenance");
});

it("refuses an incomplete top-level record and non-list choices", () => {
  expect(() => catalogue({ ...actual, extra: true })).toThrow("fields");
  expect(() => catalogue({ ...actual, colours: null })).toThrow("catalogue");
  expect(() => catalogue(null)).toThrow("object");
});
