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
 * @param fallback - The page's own sentence for a value without a message for a person.
 * @returns The message of an error, otherwise the fallback. A message that is empty or that
 *   carries the structured detail of an answer as JSON is not for a person.
 */
export function failureText(reason: unknown, fallback: string): string {
  return reason instanceof Error && /^[^\s[{]/.test(reason.message) ? reason.message : fallback;
}

/** What a person can do about a refusal that gives no reason a person can read. */
export const UNEXPLAINED_REFUSAL = "The server did not accept this. Check what you entered, or reload the page and try again.";

/**
 * Say what a refused request means and what helps, for an answer that gives no reason itself.
 *
 * @param status - HTTP status of the answer. The number says nothing to a person, so it is not named.
 */
export function refusalText(status: number): string {
  if (status === 401) return "Your sign-in has ended. Sign in again.";
  if (status === 403) return "This account is not allowed to do this.";
  if (status === 404 || status === 410) return "This is no longer available. Reload the page.";
  if (status === 408 || status === 429) return "The server is busy. Wait a minute and try again.";
  if (status >= 500) return "The server cannot answer at the moment. Try again in a few minutes.";
  return UNEXPLAINED_REFUSAL;
}

/** The sentence for a person in the JSON body of a refusal, or `undefined`. */
export function reasonIn(body: unknown): string | undefined {
  const detail = (body as { detail?: unknown } | null)?.detail;
  const reason = typeof detail === "object" ? (detail as { message?: unknown } | null)?.message : detail;
  return typeof reason === "string" && reason ? reason : undefined;
}

/** The sentence that the server gives in a refusal, or `undefined`; a gateway may answer without JSON. */
export async function statedReason(response: Response): Promise<string | undefined> {
  try {
    return reasonIn(await response.json());
  } catch {
    return undefined;
  }
}
