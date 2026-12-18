// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: mail preferences, optional-mail consent and unsubscribe

/**
 * Types and client methods for `/api/v1/mail`: the caller's mail preferences, changes to the
 * optional purposes, unsubscribing from one of them, and the public one-click unsubscribe that
 * a mail footer link confirms without a session. Required account, security, billing and
 * product-notice mail cannot be turned off here.
 *
 * @module
 */
import { request } from "./transport";

/** An optional mail purpose the account may consent to: `digest`, `research` or `marketing`. */
export type OptionalMailPurpose = "digest" | "research" | "marketing";

/** Effective consent for each optional purpose: whether a current consent is recorded. */
export interface OptionalMailConsents {
  /** Consent to the periodic digest. */
  digest: boolean;
  /** Consent to research invitations. */
  research: boolean;
  /** Consent to marketing mail. */
  marketing: boolean;
}

/** The caller's mail preferences with the effective optional-mail consents. */
export interface MailPreferences {
  /** The caller's account identifier. */
  user_id: string;
  /** Security mail; required, so it cannot be turned off here. */
  security_enabled: boolean;
  /** Account mail; required. */
  account_enabled: boolean;
  /** Billing mail; required. */
  billing_enabled: boolean;
  /** Required product notices. */
  product_notice_enabled: boolean;
  /** Stored preference for the optional digest. */
  digest_enabled: boolean;
  /** Stored preference for optional research invitations. */
  research_enabled: boolean;
  /** Stored preference for optional marketing mail. */
  marketing_enabled: boolean;
  /** Locale mail is written in. */
  preferred_locale: string;
  /** When the preferences last changed, as an ISO 8601 timestamp, or `null` if never. */
  updated_at: string | null;
  /** Effective consent for each optional purpose. */
  consents: OptionalMailConsents;
}

/** The optional mail preferences a caller may change; omitted fields are kept. */
export interface MailPreferencesPatch {
  /** Receive the periodic digest. */
  digest_enabled?: boolean;
  /** Receive research invitations. */
  research_enabled?: boolean;
  /** Receive marketing mail. */
  marketing_enabled?: boolean;
  /** Locale for mail, 2 to 16 characters. */
  preferred_locale?: string;
}

/** The outcome of unsubscribing from an optional purpose while signed in. */
export interface MailUnsubscribeResponse {
  /** Always `true`. */
  unsubscribed: true;
  /** The purpose unsubscribed from. */
  purpose: OptionalMailPurpose;
  /** The caller's preferences afterwards. */
  preferences: MailPreferences;
}

/** The outcome of a public unsubscribe link; it carries no recipient details. */
export interface PublicMailUnsubscribeResponse {
  /** Always `true`. */
  unsubscribed: true;
  /** The purpose unsubscribed from. */
  purpose: OptionalMailPurpose;
}

/** Client methods for the mail routes, merged into the shared `api` object. */
export const mailApi = {
  /** The caller's required-mail flags and optional-mail preferences and consents. */
  getMailPreferences: () => request<MailPreferences>("/api/v1/mail/preferences", {}, true),

  /** Change the caller's optional mail preferences; required mail stays on. */
  updateMailPreferences: (patch: MailPreferencesPatch) =>
    request<MailPreferences>(
      "/api/v1/mail/preferences",
      { method: "PATCH", body: JSON.stringify(patch) },
      true,
    ),

  /** Withdraw the caller's consent to one optional purpose and stop that mail. */
  unsubscribeMail: (purpose: OptionalMailPurpose) =>
    request<MailUnsubscribeResponse>(
      "/api/v1/mail/unsubscribe",
      { method: "POST", body: JSON.stringify({ purpose }) },
      true,
    ),

  /** Consume a one-click unsubscribe token from a mail footer; no session is needed. */
  confirmPublicMailUnsubscribe: (token: string) =>
    request<PublicMailUnsubscribeResponse>("/api/v1/mail/unsubscribe/confirm", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
};
