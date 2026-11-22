// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Privacy-choice refusal recognition tests
import { describe, expect, it } from "vitest";
import { BiometricChoiceRequired, refusedForChoice, rethrowBiometricRefusal, socketRefusedForChoice } from "./privacy-choice";

const BIOMETRIC = JSON.stringify({ code: "privacy_choice_required", purpose: "PUR-BIOMETRIC", reason: "missing_grant", registry_version: "1" });

describe("refusedForChoice", () => {
  it("matches the structured refusal only for the purpose it names", () => {
    expect(refusedForChoice(new Error(BIOMETRIC), "PUR-BIOMETRIC")).toBe(true);
    expect(refusedForChoice(new Error(BIOMETRIC), "PUR-PERSONALISE")).toBe(false);
  });

  it.each([
    ["a plain message", new Error("Request failed (403)")],
    ["a message that only mentions the code", new Error("privacy_choice_required PUR-BIOMETRIC")],
    ["JSON null", new Error("null")],
    ["JSON that is not an object", new Error("42")],
    ["another code", new Error(JSON.stringify({ code: "forbidden", purpose: "PUR-BIOMETRIC" }))],
    ["a value that is not an error", BIOMETRIC],
  ])("does not match %s", (_label, error) => {
    expect(refusedForChoice(error, "PUR-BIOMETRIC")).toBe(false);
  });
});

describe("socketRefusedForChoice", () => {
  const frame = { type: "error", code: "privacy_choice_required", purpose: "PUR-BIOMETRIC", reason: "missing_grant" };

  it("matches the socket refusal frame only for the purpose it names", () => {
    expect(socketRefusedForChoice(frame, "PUR-BIOMETRIC")).toBe(true);
    expect(socketRefusedForChoice(frame, "PUR-PERSONALISE")).toBe(false);
  });

  it.each([
    ["an error with a message", { type: "error", msg: "Rust engine not available" }],
    ["the code on a frame that is not an error", { ...frame, type: "ingested" }],
    ["null", null],
    ["a string", JSON.stringify(frame)],
  ])("does not match %s", (_label, value) => {
    expect(socketRefusedForChoice(value, "PUR-BIOMETRIC")).toBe(false);
  });
});

describe("rethrowBiometricRefusal", () => {
  it("turns the biometric refusal into its own error and passes everything else through", () => {
    expect(() => rethrowBiometricRefusal(new Error(BIOMETRIC))).toThrow(BiometricChoiceRequired);
    const other = new Error("server busy");
    expect(() => rethrowBiometricRefusal(other)).toThrow(other);
    expect(() => rethrowBiometricRefusal("not an error")).toThrow("not an error");
    expect(new BiometricChoiceRequired().name).toBe("BiometricChoiceRequired");
  });
});
