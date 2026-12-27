// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Privacy-choice refusal recognition tests
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BiometricChoiceRequired,
  announceWithdrawal,
  noticeVersionFor,
  onWithdrawal,
  refusedForChoice,
  rethrowBiometricRefusal,
  socketRefusedForChoice,
} from "./privacy-choice";
import { HANGING_STEP_MS } from "../../config/test/limits";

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

describe("withdrawal announcements", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reach a listener in the same tab for the purpose it watches, and only that purpose", async () => {
    const biometric = vi.fn();
    const device = vi.fn();
    const stopBiometric = onWithdrawal("PUR-BIOMETRIC", biometric);
    const stopDevice = onWithdrawal("PUR-DEVICE", device);
    announceWithdrawal("PUR-BIOMETRIC");
    await vi.waitFor(() => expect(biometric).toHaveBeenCalledTimes(1), { timeout: HANGING_STEP_MS });
    expect(device).not.toHaveBeenCalled();
    stopBiometric();
    announceWithdrawal("PUR-BIOMETRIC");
    announceWithdrawal("PUR-DEVICE");
    await vi.waitFor(() => expect(device).toHaveBeenCalledTimes(1), { timeout: HANGING_STEP_MS });
    expect(biometric).toHaveBeenCalledTimes(1);
    stopDevice();
  });

  it("do nothing where the browser has no BroadcastChannel", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const listener = vi.fn();
    expect(() => onWithdrawal("PUR-BIOMETRIC", listener)()).not.toThrow();
    expect(() => announceWithdrawal("PUR-BIOMETRIC")).not.toThrow();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("the notice version of a purpose", () => {
  const registry = {
    purpose_registry_version: "2026-12-15.1",
    purposes: [
      { id: "PUR-BIOMETRIC", notice_version: "2026-12-15.1" },
      { id: "PUR-PERSONALISE", notice_version: "2026-07-30.1" },
    ],
  } as Parameters<typeof noticeVersionFor>[0];

  it("is the purpose's own, so a revised notice elsewhere changes nothing for it", () => {
    expect(noticeVersionFor(registry, "PUR-PERSONALISE")).toBe("2026-07-30.1");
    expect(noticeVersionFor(registry, "PUR-BIOMETRIC")).toBe("2026-12-15.1");
  });

  it("falls back to the registry version for a purpose the registry does not list", () => {
    expect(noticeVersionFor(registry, "PUR-DEVICE")).toBe("2026-12-15.1");
  });
});
