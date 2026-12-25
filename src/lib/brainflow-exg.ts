// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Connection selectors for assignable BrainFlow electrodes

/** Transport selector for boards whose physical inputs can serve EEG, EMG or ECG. */
export const SHARED_EXG_SELECTORS: ReadonlyMap<string, "serial_port" | "mac_address"> = new Map([
  ["freeeeg32", "serial_port"],
  ["freeeeg128", "serial_port"],
  ["ironbci_32", "serial_port"],
  ["mentalab_explore_4", "mac_address"],
  ["mentalab_explore_8", "mac_address"],
  ["mentalab_explore_plus_8", "mac_address"],
  ["mentalab_explore_plus_32", "mac_address"],
]);
