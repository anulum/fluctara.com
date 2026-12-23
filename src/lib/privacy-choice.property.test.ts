// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Purpose-specific privacy decisions
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { noticeVersionFor, refusedForChoice, socketRefusedForChoice } from "./privacy-choice";

const choices = fc.uniqueArray(
  fc.constantFrom("PUR-BIOMETRIC", "PUR-DEVICE", "PUR-PERSONALISE", "PUR-RESEARCH"),
  { minLength: 2 },
);

it("matches the refused purpose across HTTP and socket deliveries", () => {
  return fc.assert(fc.property(choices, fc.nat(), (ids, index) => {
    const purpose = ids[index % ids.length];
    const frame = { type: "error", code: "privacy_choice_required", purpose };
    const refusal = new Error(JSON.stringify({ code: frame.code, purpose }));
    for (const id of ids) {
      expect(refusedForChoice(refusal, id)).toBe(id === purpose);
      expect(socketRefusedForChoice(frame, id)).toBe(id === purpose);
    }
    expect(socketRefusedForChoice({ ...frame, type: "result" }, purpose)).toBe(false);
  }));
});

it("keeps all other notice versions when one purpose changes and the registry is reordered", () => {
  return fc.assert(fc.property(choices, fc.nat(), (ids, index) => {
    const purposes = ids.map((id, i) => ({
      id, label: id, notice_version: "notice-" + i, optional: true, allowed_actions: ["use"],
      grant_mode: "active_explicit_grant", withdrawal_effect: "stop_and_delete_stored_results",
      retention_profile: "account", recipients: [],
    }));
    const revised = index % ids.length;
    purposes[revised].notice_version = "updated";
    const registry = { purpose_registry_version: "fallback", purposes: purposes.reverse() };
    ids.forEach((id, i) => {
      expect(noticeVersionFor(registry, id)).toBe(i === revised ? "updated" : "notice-" + i);
    });
    expect(noticeVersionFor(registry, "PUR-UNKNOWN")).toBe("fallback");
  }));
});
