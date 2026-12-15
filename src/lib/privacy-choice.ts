// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Recognise the server's refusal for a privacy choice that is not given

import type { PrivacyRegistry } from "./api";

/** The server refused body readings because the biometric choice is not given. */
export class BiometricChoiceRequired extends Error {
  constructor() {
    super("The biometric choice is required to send body readings");
    this.name = "BiometricChoiceRequired";
  }
}

/**
 * Whether ``error`` is the server's 403 ``privacy_choice_required`` answer naming ``purpose``.
 *
 * The shared transport turns that answer's structured detail into the error message as JSON, so
 * the message is parsed and both the code and the purpose must match.
 */
export function refusedForChoice(error: unknown, purpose: string): boolean {
  if (!(error instanceof Error)) return false;
  let detail: unknown;
  try {
    detail = JSON.parse(error.message);
  } catch {
    return false;
  }
  return namesChoice(detail, purpose);
}

/**
 * Whether ``frame`` is a socket's ``privacy_choice_required`` error frame naming ``purpose``.
 *
 * Sockets answer an action that carries readings without the choice with this frame and stay
 * open, so a page can tell it apart from an error that has a message to show.
 */
export function socketRefusedForChoice(frame: unknown, purpose: string): boolean {
  return namesChoice(frame, purpose) && (frame as Record<string, unknown>).type === "error";
}

/** Whether ``value`` is an object whose ``code`` is the choice refusal for ``purpose``. */
function namesChoice(value: unknown, purpose: string): boolean {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return row.code === "privacy_choice_required" && row.purpose === purpose;
}

/** Rethrow a biometric-choice refusal as {@link BiometricChoiceRequired}, anything else unchanged. */
export function rethrowBiometricRefusal(error: unknown): never {
  if (refusedForChoice(error, "PUR-BIOMETRIC")) throw new BiometricChoiceRequired();
  throw error;
}

const WITHDRAWALS = "fluctara:privacy-withdrawal";

/** Tell every tab of this origin, this one included, that the choice for ``purpose`` is withdrawn. */
export function announceWithdrawal(purpose: string): void {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(WITHDRAWALS);
  channel.postMessage(purpose);
  channel.close();
}

/** Listen for withdrawals across tabs and return a function to close this subscription. */
export function onWithdrawal(purpose: string, listener: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => undefined;
  const channel = new BroadcastChannel(WITHDRAWALS);
  channel.onmessage = (event) => {
    if (event.data === purpose) listener();
  };
  return () => channel.close();
}

/**
 * Notice version a decision for one purpose must carry.
 *
 * Each purpose has a version of its own, so revising one notice leaves the other choices in
 * force. A registry that does not list the purpose answers with its registry version.
 */
export function noticeVersionFor(
  registry: Pick<PrivacyRegistry, "purpose_registry_version" | "purposes">,
  purposeId: string,
): string {
  const purpose = registry.purposes.find((candidate) => candidate.id === purposeId);
  return purpose?.notice_version ?? registry.purpose_registry_version;
}
