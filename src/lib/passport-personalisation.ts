// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The calibration passport and, when it holds hearing thresholds, the personalisation choice
import { useEffect, useState } from "react";
import { api } from "./api";
import { personalisationGranted } from "./calibration-compensation";
import { calibrationPassportApi } from "./calibration-passport-api";
import type { CalibrationPassport } from "./calibration-passport-contracts";

/** The listener's passport and whether playback may be personalised from it. */
export interface PassportPersonalisation {
  /** The stored passport, or ``null`` when there is none or it could not be read. */ passport: CalibrationPassport | null;
  /**
   * Whether the personalisation choice is granted; ``null`` while unknown, and always ``null`` when
   * the passport holds no hearing thresholds (nothing on playback depends on the choice then).
   */
  personalise: boolean | null;
}

/**
 * Read the passport once and, when it holds hearing thresholds, the personalisation choice.
 *
 * The passport is optional: without one, or when it cannot be read, both stay ``null``. Ear balance
 * and level targets use the thresholds only while the choice is granted.
 */
export function usePassportPersonalisation(): PassportPersonalisation {
  const [state, setState] = useState<PassportPersonalisation>({ passport: null, personalise: null });
  useEffect(() => {
    const controller = new AbortController();
    calibrationPassportApi.read(controller.signal)
      .then(async (stored) => {
        if (stored === null) return;
        setState({ passport: stored, personalise: null });
        if (stored.components.hearing === null) return;
        const decisions = await api.privacyConsents();
        if (!controller.signal.aborted) setState({ passport: stored, personalise: personalisationGranted(decisions) });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return state;
}
