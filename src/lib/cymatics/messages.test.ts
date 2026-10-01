// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cymatics source and traditional interpretation copy tests
import { expect, it } from "vitest";
import { cymaticsMessages } from "./messages";
import { KINDS, PALETTES } from "./contracts";
import { PRESETS } from "./catalogue";

it("carries every migrated choice in both languages and explains the actual PCM data flow", () => {
  for (const language of ["en", "sk"]) {
    const messages = cymaticsMessages(language);
    expect(Object.keys(messages.kinds)).toEqual([...KINDS]);
    expect(Object.keys(messages.palettes)).toEqual([...PALETTES]);
    expect(Object.keys(messages.presets)).toEqual(Object.keys(PRESETS));
    expect(messages.audioPrivacy).toContain("PCM"); expect(messages.limits).toContain("EEG");
    expect(messages.semantics.scpn).toMatch(/not applied|nemení/);
  }
  expect(cymaticsMessages("de")).toBe(cymaticsMessages("en"));
});
