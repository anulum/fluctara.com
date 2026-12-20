// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The calibration passport and, when it holds hearing thresholds, the personalisation choice
import { useEffect, useRef, useState } from "react";
import { onWithdrawal } from "./privacy-choice";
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

/** Consent-scoped controls for the rendered audio element and its level selector. */
export interface PassportPlayback extends PassportPersonalisation {
  /** Incremented to retire previous hearing-device confirmations. */
  revision: number;
  /** Remount the audio player if removing personal attenuation could raise its gain. */
  playerKey: number;
  /** Whether the listener selected interaural compensation for this consent period. */
  balanceEars: boolean;
  /** Apply or remove the listener’s ear balance choice. */
  setBalanceEars: (enabled: boolean) => void;
  /** Maximum allowed gain, from zero to unity, for this rendered file. */
  ceiling: number;
  /** Update the gain limit after target selection or file replacement. */
  setCeiling: (gain: number) => void;
}

/**
 * Read the current calibration, refreshing it after either relevant withdrawal.
 * A render using attenuation gets a fresh, stopped player before removing the
 * cuts. Ordinary playback keeps its identity. Device confirmation always expires.
 *
 * @param retireDraft Discard protocol-specific uses of the previous passport.
 */
export function usePassportPersonalisation(retireDraft?: () => void): PassportPlayback {
  const [state, setState] = useState<PassportPersonalisation>({ passport: null, personalise: null });
  const [revision, setRevision] = useState(0);
  const [playerKey, setPlayerKey] = useState(0);
  const [balanceEars, setBalanceEars] = useState(false);
  const [ceiling, setCeiling] = useState(1);
  const retire = useRef<() => void>(undefined);
  useEffect(() => {
    retire.current = () => {
      if (balanceEars || ceiling < 1) setPlayerKey((key) => key + 1);
      setBalanceEars(false);
      setCeiling(1);
      retireDraft?.();
    };
  }, [balanceEars, ceiling, retireDraft]);

  useEffect(() => {
    let controller = new AbortController();
    /** Ignore results belonging to a withdrawn choice, even if delivery outlives abort. */
    async function read(signal: AbortSignal) {
      const stored = await calibrationPassportApi.read(signal);
      if (signal.aborted || stored === null) return;
      setState({ passport: stored, personalise: null });
      if (stored.components.hearing === null) return;
      const decisions = await api.privacyConsents();
      if (!signal.aborted) setState({ passport: stored, personalise: personalisationGranted(decisions) });
    }
    /** Retire personal audio before reading what remains on the account. */
    const refresh = () => {
      controller.abort();
      retire.current?.();
      setState({ passport: null, personalise: null });
      setRevision((current) => current + 1);
      controller = new AbortController();
      void read(controller.signal).catch(() => undefined);
    };
    const stopBiometric = onWithdrawal("PUR-BIOMETRIC", refresh);
    const stopPersonalisation = onWithdrawal("PUR-PERSONALISE", refresh);
    void read(controller.signal).catch(() => undefined);
    return () => {
      controller.abort();
      stopBiometric();
      stopPersonalisation();
    };
  }, []);
  return { ...state, revision, playerKey, balanceEars, setBalanceEars, ceiling, setCeiling };
}
