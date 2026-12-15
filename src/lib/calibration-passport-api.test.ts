// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration passport API client tests
import { afterEach, describe, expect, it, vi } from "vitest";

const authenticatedJson = vi.fn();
vi.mock("./api", () => ({ authenticatedJson: (...args: unknown[]) => authenticatedJson(...args) }));

import { BiometricChoiceRequired } from "@/lib/privacy-choice";
import { calibrationPassportApi, PersonalisationChoiceRequired } from "./calibration-passport-api";
import { emptyComponents, parsePassport } from "./calibration-passport-contracts";
import { fullPassport } from "@/components/calibration/calibration-fixtures";

const signal = new AbortController().signal;

afterEach(() => {
  authenticatedJson.mockReset();
  vi.unstubAllGlobals();
});

describe("calibrationPassportApi", () => {
  it("reads and validates the current passport", async () => {
    authenticatedJson.mockResolvedValueOnce({ passport: fullPassport() });
    expect((await calibrationPassportApi.read(signal))?.revision).toBe(3);
    expect(authenticatedJson).toHaveBeenCalledWith("/api/v1/calibration/passport", { signal });
  });

  it("saves against the revision it read with a fresh idempotency key", async () => {
    const current = parsePassport(fullPassport());
    authenticatedJson.mockResolvedValueOnce(fullPassport({ revision: 4 }));
    const saved = await calibrationPassportApi.save(current, current.components, signal);
    expect(saved.revision).toBe(4);
    const [path, init] = authenticatedJson.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/v1/calibration/passport");
    const body = JSON.parse(String(init.body)) as { idempotency_key: string; expected_revision: number };
    expect(init.method).toBe("POST");
    expect(body.expected_revision).toBe(3);
    expect(body.idempotency_key).toMatch(/^calibration\.[a-z0-9-]+$/);
  });

  it("starts at revision 0 and builds a key without crypto.randomUUID", async () => {
    vi.stubGlobal("crypto", {});
    authenticatedJson.mockResolvedValueOnce(fullPassport({ revision: 1 }));
    await calibrationPassportApi.save(null, emptyComponents(), signal);
    const body = JSON.parse(String((authenticatedJson.mock.calls[0] as [string, RequestInit])[1].body)) as {
      idempotency_key: string;
      expected_revision: number;
    };
    expect(body.expected_revision).toBe(0);
    expect(body.idempotency_key).toMatch(/^calibration\.[a-z0-9-]+$/);
  });

  it("turns a missing personalisation choice into its own error and passes others through", async () => {
    authenticatedJson.mockRejectedValueOnce(new Error('{"code":"privacy_choice_required","purpose":"PUR-PERSONALISE"}'));
    await expect(calibrationPassportApi.save(null, emptyComponents(), signal)).rejects.toBeInstanceOf(PersonalisationChoiceRequired);
    authenticatedJson.mockRejectedValueOnce(new Error('{"code":"privacy_choice_required","purpose":"PUR-BIOMETRIC"}'));
    await expect(calibrationPassportApi.save(null, emptyComponents(), signal)).rejects.toBeInstanceOf(BiometricChoiceRequired);
    authenticatedJson.mockRejectedValueOnce(new Error("expected revision 0, current revision is 1"));
    await expect(calibrationPassportApi.save(null, emptyComponents(), signal)).rejects.toThrow("expected revision 0");
    authenticatedJson.mockRejectedValueOnce("not an error");
    await expect(calibrationPassportApi.save(null, emptyComponents(), signal)).rejects.toBe("not an error");
  });

  it("deletes and validates the deletion answer", async () => {
    authenticatedJson.mockResolvedValueOnce({ deleted: true });
    expect(await calibrationPassportApi.remove(signal)).toBe(true);
    expect(authenticatedJson).toHaveBeenCalledWith("/api/v1/calibration/passport", { method: "DELETE", signal });
    authenticatedJson.mockResolvedValueOnce({ deleted: "yes" });
    await expect(calibrationPassportApi.remove(signal)).rejects.toThrow("Invalid passport deletion response");
    authenticatedJson.mockResolvedValueOnce(null);
    await expect(calibrationPassportApi.remove(signal)).rejects.toThrow("Invalid passport deletion response");
  });
});
