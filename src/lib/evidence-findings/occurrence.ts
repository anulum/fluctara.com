// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Occurrence time of a corrected evidence finding

/**
 * Return the occurrence to submit for an edited `datetime-local` value.
 *
 * A browser normalises that input to the shortest form of its time, so the
 * text the user leaves untouched can differ from the stored value
 * (`12.340` reads back as `12.34`, `:00.000` as nothing). Comparing instants
 * keeps an unchanged occurrence byte-identical to the stored one; a changed
 * instant becomes its canonical UTC ISO string.
 *
 * @param time - The input's value, read as UTC wall time (no zone suffix).
 * @param stored - The finding's stored `occurred_at`, or `null` when creating.
 * @returns The stored string when it names the same instant, otherwise the new ISO string.
 * @throws RangeError when `time` is not a valid date and time.
 */
export function correctedOccurrence(time: string, stored: string | null): string {
  const edited = new Date(time + "Z");
  return stored !== null && edited.getTime() === new Date(stored).getTime() ? stored : edited.toISOString();
}
