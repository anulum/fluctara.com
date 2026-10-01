// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Complete model interface language selection

import { expect, it } from "vitest";
import { modelMessages } from "./neuron-model-messages";

it("provides both complete vocabularies, correct seed limits and an English fallback", () => {
  const en = modelMessages("en"), sk = modelMessages("sk");
  expect(sk.title).toBe("Model jedného neurónu"); expect(en.title).toBe("Single-neuron model");
  expect(modelMessages("de")).toEqual(en);
  expect(Object.keys(sk)).toEqual(Object.keys(en));
  expect(Object.keys(sk.fields)).toEqual(Object.keys(en.fields));
  expect(Object.keys(sk.activity)).toEqual(Object.keys(en.activity));
  expect(en.seedHint).toContain("18446744073709551615"); expect(sk.seedHint).toContain("18446744073709551615");
  expect(sk.cancelled).toContain("overenie uloženého stavu");
  expect(en.fixedHint).toContain("noiseless"); expect(sk.fixedHint).toContain("bez šumu");
});
