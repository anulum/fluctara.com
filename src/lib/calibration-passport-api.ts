// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Runtime-checked calibration passport API client

import { refusedForChoice, rethrowBiometricRefusal } from "./privacy-choice";
import { authenticatedJson } from "./api";
import {
  parsePassport,
  parsePassportView,
  type CalibrationPassport,
  type PassportComponents,
} from "./calibration-passport-contracts";

const PATH = "/api/v1/calibration/passport";

/** The server refused a write because the personalisation choice is not active. */
export class PersonalisationChoiceRequired extends Error {
  constructor() {
    super("The personalisation choice is required to save calibration results");
    this.name = "PersonalisationChoiceRequired";
  }
}

function idempotencyKey(): string {
  const random = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `calibration.${random.toLowerCase()}`;
}

/** Authenticated passport operations with runtime validation of every answer. */
export const calibrationPassportApi = {
  /** Read the caller's current passport, or ``null`` before the first revision. */
  async read(signal: AbortSignal): Promise<CalibrationPassport | null> {
    return parsePassportView(await authenticatedJson<unknown>(PATH, { signal }));
  },
  /**
   * Save a complete new revision on top of ``current``.
   *
   * Server-measured components must be passed back unchanged (the server refuses an
   * edited one); a refusal for a missing personalisation choice becomes
   * {@link PersonalisationChoiceRequired}. A revision containing IAF can also
   * require a separate biometric choice.
   */
  async save(
    current: CalibrationPassport | null,
    components: PassportComponents,
    signal: AbortSignal,
  ): Promise<CalibrationPassport> {
    const body = JSON.stringify({
      idempotency_key: idempotencyKey(),
      expected_revision: current?.revision ?? 0,
      components,
    });
    try {
      return parsePassport(await authenticatedJson<unknown>(PATH, { method: "POST", body, signal }));
    } catch (error) {
      if (refusedForChoice(error, "PUR-PERSONALISE")) {
        throw new PersonalisationChoiceRequired();
      }
      rethrowBiometricRefusal(error);
    }
  },
  /** Delete the caller's passport; ``false`` when there was none. */
  async remove(signal: AbortSignal): Promise<boolean> {
    const result = await authenticatedJson<unknown>(PATH, { method: "DELETE", signal });
    if (typeof result !== "object" || result === null || typeof (result as { deleted?: unknown }).deleted !== "boolean") {
      throw new Error("Invalid passport deletion response");
    }
    return (result as { deleted: boolean }).deleted;
  },
};
