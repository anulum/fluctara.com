// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Connection selectors for assignable BrainFlow electrodes

const SERIAL_OPENBCI = ["openbci_cyton", "openbci_cyton_daisy", "openbci_ganglion"] as const;

/** Both Ganglion transports expose the same four assignable inputs. */
export const OPENBCI_EXG = [...SERIAL_OPENBCI, "openbci_ganglion_native"] as const;

const STANDARD = ["emg", "ecg"] as const;
const WITH_EOG = [...STANDARD, "eog"] as const;

/** Select only the alternate measurements advertised on every shared row. */
export function sharedModalities(type: string) {
  return OPENBCI_EXG.some(id => id === type) ? WITH_EOG : STANDARD;
}

/** Local transport selector for boards with assignable physical inputs. */
export const SHARED_EXG_SELECTORS: ReadonlyMap<string, "serial_port" | "mac_address"> = new Map([
  ...SERIAL_OPENBCI.map(type => [type, "serial_port"] as const),
  ["openbci_ganglion_native", "mac_address"],
  ["freeeeg32", "serial_port"],
  ["freeeeg128", "serial_port"],
  ["ironbci_32", "serial_port"],
  ["mentalab_explore_4", "mac_address"],
  ["mentalab_explore_8", "mac_address"],
  ["mentalab_explore_plus_8", "mac_address"],
  ["mentalab_explore_plus_32", "mac_address"],
]);
