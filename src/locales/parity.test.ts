// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CI parity, ICU plural formatting, and RTL direction tests for locale catalogues.

import { describe, expect, it } from "vitest";
import { arsisMessages } from "@/lib/arsis/messages";
import { calibrationMessages } from "@/lib/calibration-messages";
import { cymaticsMessages } from "@/lib/cymatics/messages";
import { sleepMessages } from "@/lib/sleep/messages";
import { togetherMessages } from "@/lib/together/messages";
import { NAVIGATION } from "@/lib/features";
import {
  auditLocaleCatalogues,
  createPseudoRtlCatalogue,
  directionForLocale,
  EN_CATALOGUE,
  extractPlaceholders,
  flattenCatalogue,
  formatMessage,
  LOCALE_CATALOGUES,
  PSEUDO_RTL_CATALOGUE,
  PSEUDO_RTL_LOCALE,
  SK_CATALOGUE,
  SUPPORTED_LOCALES,
} from "./index";

describe("locale catalogue parity gate", () => {
  it("keeps unreviewed safety and consent copy in English across feature catalogues", () => {
    expect(arsisMessages("sk")).toMatchObject({
      needsChoice: arsisMessages("en").needsChoice,
      contextNote: arsisMessages("en").contextNote,
      toneNote: arsisMessages("en").toneNote,
    });
    expect(calibrationMessages("sk")).toMatchObject({
      anchorsHint: calibrationMessages("en").anchorsHint,
      limits: calibrationMessages("en").limits,
      resonanceHint: calibrationMessages("en").resonanceHint,
      resonanceNotSaved: calibrationMessages("en").resonanceNotSaved,
      resonanceNeedsChoice: calibrationMessages("en").resonanceNeedsChoice,
      loopbackGuidance: calibrationMessages("en").loopbackGuidance,
      loopbackUnpinnedSinkWarning: calibrationMessages("en").loopbackUnpinnedSinkWarning,
      iafNeedsChoice: calibrationMessages("en").iafNeedsChoice,
      needsChoice: calibrationMessages("en").needsChoice,
    });
    expect(cymaticsMessages("sk")).toMatchObject({
      retrying: cymaticsMessages("en").retrying,
      limits: cymaticsMessages("en").limits,
      audioPrivacy: cymaticsMessages("en").audioPrivacy,
      consent: cymaticsMessages("en").consent,
      liveFieldConsent: cymaticsMessages("en").liveFieldConsent,
    });
    expect(sleepMessages("sk")).toMatchObject({
      tmrOpenLoopOptIn: sleepMessages("en").tmrOpenLoopOptIn,
      tmrOpenLoopAck: sleepMessages("en").tmrOpenLoopAck,
      tmrCapsSummary: sleepMessages("en").tmrCapsSummary,
      tmrGatedRequiresLiveEeg: sleepMessages("en").tmrGatedRequiresLiveEeg,
    });
    expect(togetherMessages("sk")).toMatchObject({
      hostResponsesHint: togetherMessages("en").hostResponsesHint,
      privacyNotice: togetherMessages("en").privacyNotice,
      scopeNoneHint: togetherMessages("en").scopeNoneHint,
      scopeAggregateHint: togetherMessages("en").scopeAggregateHint,
      scopeHostHint: togetherMessages("en").scopeHostHint,
      scopeRoomHint: togetherMessages("en").scopeRoomHint,
      biometricChoiceNotice: togetherMessages("en").biometricChoiceNotice,
      selfReportPolicyNote: togetherMessages("en").selfReportPolicyNote,
      checkInNotePrivacyHint: togetherMessages("en").checkInNotePrivacyHint,
      roomBandPolicyNote: togetherMessages("en").roomBandPolicyNote,
    });
  });

  it("passes with zero missing, extra, empty, or placeholder defects across shipped locales", () => {
    const issues = auditLocaleCatalogues(
      EN_CATALOGUE as unknown as Record<string, unknown>,
      Object.fromEntries(
        SUPPORTED_LOCALES.map((loc) => [loc, LOCALE_CATALOGUES[loc] as unknown as Record<string, unknown>]),
      ),
    );
    expect(issues).toEqual([]);
  });

  it("covers every navigation route navKey in every shipped locale", () => {
    for (const locale of SUPPORTED_LOCALES) {
      const catalogue = LOCALE_CATALOGUES[locale];
      for (const route of NAVIGATION) {
        expect(catalogue.app.nav[route.navKey!]).toBeTruthy();
      }
    }
  });

  it("refuses missing keys, extra keys, blank entries, unfinished markers, unbalanced braces, and placeholder drift", () => {
    const ref = {
      greeting: "Hello {name}",
      count: "{count, plural, one {# item} other {# items}}",
    };
    const broken = {
      greeting: "Ahoj {user}",
      extraKey: "unused",
    };
    const issues = auditLocaleCatalogues(ref, { sk: broken });
    expect(issues.map((i) => `${i.kind}:${i.key}`)).toEqual([
      "placeholder_mismatch:greeting",
      "missing:count",
      "extra:extraKey",
    ]);

    const markerIssues = auditLocaleCatalogues(
      { a: "Valid", b: "Valid {n}" },
      { sk: { a: "   ", b: "TBD translate {n" } },
    );
    expect(markerIssues.map((i) => i.kind)).toEqual([
      "empty",
      "placeholder_marker",
      "unbalanced_braces",
    ]);

    const refDefects = auditLocaleCatalogues(
      { blank: "", unfinished: "TBD", broken: "Hi {name" },
      {},
    );
    expect(refDefects.map((i) => i.kind)).toEqual([
      "empty",
      "placeholder_marker",
      "unbalanced_braces",
    ]);
  });

  it("rejects malformed placeholder syntax and unmatched closing braces", () => {
    expect(() => extractPlaceholders("Hello } world")).toThrow(SyntaxError);
    expect(() => extractPlaceholders("Hello {123}")).toThrow(SyntaxError);
    expect(() => extractPlaceholders("{count, plural, one x}")).toThrow(SyntaxError);
    expect(() => extractPlaceholders("{count, plural, one {unclosed}")).toThrow(SyntaxError);
    expect(() => formatMessage("bad }")).toThrow(SyntaxError);
  });

  it("formats named placeholders and ICU plural templates in English and Slovak", () => {
    expect(formatMessage("Hello {name}", { name: "Fluctara" })).toBe("Hello Fluctara");
    expect(extractPlaceholders("{count, plural, one {{user} has 1} other {{user} has #}}")).toEqual(["count", "user"]);
    expect(formatMessage("Keep {missing}", {})).toBe("Keep {missing}");
    expect(formatMessage("{n, unknown, x}", { n: 5 })).toBe("5");
    expect(formatMessage("{n, unknown, x}", {})).toBe("{n}");
    expect(formatMessage(EN_CATALOGUE.language.languagesAvailable, { count: 0 })).toBe(
      "No languages available",
    );
    expect(formatMessage(EN_CATALOGUE.language.languagesAvailable, { count: 1 })).toBe(
      "1 language available",
    );
    expect(formatMessage(EN_CATALOGUE.language.languagesAvailable, { count: 4 })).toBe(
      "4 languages available",
    );
    expect(formatMessage(SK_CATALOGUE.language.languagesAvailable, { count: 1 }, "sk")).toBe(
      "1 dostupný jazyk",
    );
    expect(formatMessage(SK_CATALOGUE.language.languagesAvailable, { count: 3 }, "sk")).toBe(
      "3 dostupné jazyky",
    );
    expect(formatMessage(SK_CATALOGUE.language.languagesAvailable, { count: 2.5 }, "sk")).toBe(
      "2.5 dostupného jazyka",
    );
    expect(formatMessage(SK_CATALOGUE.language.languagesAvailable, { count: 5 }, "sk")).toBe(
      "5 dostupných jazykov",
    );
    expect(() => extractPlaceholders("{n, plural, one {#}}")).toThrow(SyntaxError);
    expect(() => formatMessage("{n, plural, one {#}}", { n: 2 }, "sk")).toThrow(SyntaxError);
    const missingOtherIssues = auditLocaleCatalogues(
      { msg: "{n, plural, one {# item} other {# items}}" },
      { sk: { msg: "{n, plural, one {# položka} few {# položky}}" } },
    );
    expect(missingOtherIssues).toHaveLength(1);
    expect(missingOtherIssues[0].kind).toBe("unbalanced_braces");
    expect(missingOtherIssues[0].detail).toMatch(/other/i);
    expect(formatMessage("{n, plural, other {#}}", {})).toBe("0");
  });

  it("resolves text direction for LTR, RTL, BCP-47 regional subtags, and deterministic pseudo-RTL", () => {
    expect(directionForLocale(null)).toBe("ltr");
    expect(directionForLocale("")).toBe("ltr");
    expect(directionForLocale("en")).toBe("ltr");
    expect(directionForLocale("sk-SK")).toBe("ltr");
    expect(directionForLocale("ar")).toBe("rtl");
    expect(directionForLocale("ar-SA")).toBe("rtl");
    expect(directionForLocale("he_IL")).toBe("rtl");
    expect(directionForLocale("fa")).toBe("rtl");
    expect(directionForLocale("ur")).toBe("rtl");
    expect(directionForLocale(PSEUDO_RTL_LOCALE)).toBe("rtl");
    expect(directionForLocale("qps-rtl-x-audit")).toBe("rtl");
  });

  it("preserves exact key and placeholder parity in the deterministic pseudo-RTL catalogue", () => {
    const pseudo = createPseudoRtlCatalogue(EN_CATALOGUE);
    expect(pseudo.app.brand).toContain("Fluctara");
    expect(PSEUDO_RTL_CATALOGUE.app.brand).toBe(pseudo.app.brand);
    expect(
      auditLocaleCatalogues(
        EN_CATALOGUE as unknown as Record<string, unknown>,
        { [PSEUDO_RTL_LOCALE]: pseudo as unknown as Record<string, unknown> },
      ),
    ).toEqual([]);
    expect(flattenCatalogue({ nested: { a: "x" }, ignored: 42, arr: ["no"] })).toEqual({
      "nested.a": "x",
    });
  });
});
