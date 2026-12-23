// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Text shown for a failed action

/**
 * Text that a page shows for a failed action.
 *
 * @param reason - What the action was rejected with; JavaScript allows any value.
 * @param fallback - The page's own sentence for a value without a message.
 * @returns The message of an error, otherwise the fallback.
 */
export function failureText(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}
