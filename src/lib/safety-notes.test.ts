// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Safety notes stay in the reviewed English wording in every interface language
import { expect, it } from "vitest";
import { arsisMessages } from "./arsis/messages";
import { cymaticsMessages } from "./cymatics/messages";
import { findingMessages } from "./evidence-findings/messages";
import { modelMessages } from "./neuron-model-messages";
import { progressMessages } from "./progress/messages";
import { sleepMessages } from "./sleep/messages";
import { ssgfMessages } from "./ssgf/messages";

const notes: Record<string, (language: string) => string[]> = {
  arsis: (language) => {
    const { limits, reportNote, ratingNote, sourceNote, scalarNote } = arsisMessages(language);
    return [limits, reportNote, ratingNote, sourceNote, scalarNote];
  },
  cymatics: (language) => [cymaticsMessages(language).limits],
  findings: (language) => [findingMessages(language).limits],
  "neuron model": (language) => [modelMessages(language).limits],
  progress: (language) => [progressMessages(language).limits],
  sleep: (language) => {
    const { limits, catalogueNote, cueNote, clockNote } = sleepMessages(language);
    return [limits, catalogueNote, cueNote, clockNote];
  },
  ssgf: (language) => [ssgfMessages(language).limits],
};

it.each(Object.keys(notes))("shows the English safety notes of the %s page on a Slovak interface", (page) => {
  expect(notes[page]("sk")).toEqual(notes[page]("en"));
});
