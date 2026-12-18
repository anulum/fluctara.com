// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: accounts, sessions, passkeys and second factors

/**
 * Types and client methods for `/api/v1/auth`: registration and address verification,
 * password and passkey sign-in with the TOTP second factor, the session snapshot and sign-out,
 * address change, password reset, account preferences, passkey management and recovery, and
 * TOTP enrolment. Session-changing calls run under the shared browser session lock.
 *
 * @module
 */
import { withRequestDeadline } from "../api-request-deadline";
import {
  sameSessionLineage,
  sessionEpoch,
  withSessionLock,
  type PublishSessionTransition,
} from "../session-transition";
import type { AuthenticationOptionsJson, CredentialJson, RegistrationOptionsJson } from "../webauthn";
import {
  discardBody,
  endSession,
  request,
  requestResponse,
  StaleSessionError,
} from "./transport";

/** The signed-in account as the server describes it. */
export interface User {
  /** Account identifier. */
  id: string;
  /** Verified sign-in address. */
  email: string;
  /** Name shown in the app. */
  display_name: string;
  /** When the account was created, as an ISO 8601 timestamp. */
  created_at?: string;
  /** When the address was verified, or `null` before verification. */
  email_verified_at?: string | null;
  /** Account preferences, for example the IANA `time_zone`. */
  preferences?: Record<string, unknown>;
  /** Whether the account has a password besides its passkeys; when absent the app assumes it has one. */
  has_password?: boolean;
}

/** A successful sign-in: the session cookies are set and their token metadata returned. */
export interface AuthResponse {
  /** The access token, also set as an httpOnly cookie. */
  token: string;
  /** The CSRF token to echo on state-changing requests. */
  csrf: string;
  /** The signed-in account. */
  user: User;
}

/** Privacy-preserving acceptance of an email-change request. */
export interface EmailChangeRequestResponse {
  /** Same result regardless of whether the requested address is available. */
  status: "confirmation_if_available";
}

/** Server confirmation that an address changed and its direct authorities were held. */
export interface EmailChangeConfirmationResponse {
  /** The verified account address was replaced. */
  email_changed: true;
  /** A lifetime product grant cannot move without separate approval. */
  grant_suspended: true;
  /** An operator role cannot move without separate approval. */
  operator_suspended: true;
}

/** One registered passkey, as the account portal lists it. */
export interface PasskeySummary {
  /** Credential identifier. */
  credential_id: string;
  /** Label the user gave the passkey. */
  label: string;
  /** `single_device` or `multi_device` (synced), as the authenticator reported. */
  device_type: string;
  /** Whether the passkey is backed up by its provider. */
  backed_up: boolean;
  /** Transports the authenticator supports, for example `internal` or `usb`. */
  transports: string[];
  /** When the passkey was registered. */
  created_at: string;
  /** When it was last used, or `null`. */
  last_used_at: string | null;
  /** Authenticator model identifier (AAGUID) the passkey reported at enrolment, when known. */
  aaguid?: string;
  /** Whether the server verified the authenticator's attestation against its metadata. */
  attestation_verified?: boolean;
}

/** Fresh possession proof accepted before adding a new passkey. */
export type PasskeyRegistrationProof =
  | string
  | {
      /** The account password, for an account that has one. */
      password?: string;
      /** One-shot token of the re-authentication ceremony the server issued. */
      reauth_ceremony_token?: string;
      /** The existing passkey's assertion that answers that ceremony. */
      reauth_credential?: CredentialJson;
    };

/** A server-issued ceremony: its one-shot token and the browser's options. */
export interface PasskeyCeremony<TOptions> {
  /** One-shot token that the matching verify call must return. */
  ceremony_token: string;
  /** Options to pass to the browser's WebAuthn call. */
  options: TOptions;
}

/** A created account that still has to verify its address. */
export interface RegistrationResponse {
  /** Always `true`: sign-in waits for the verification mail. */
  verification_required: true;
  /** The new, unverified account. */
  user: User;
}

/** Acceptance of a password-reset request. */
export interface PasswordResetRequestResponse {
  /** Same answer whether or not the address has an account. */
  status: "reset_if_needed";
}

/** Confirmation that the password was reset. */
export interface PasswordResetConfirmResponse {
  /** Always `true`. */
  password_reset: true;
}

/** Login returns this instead of a session when the account has TOTP enabled. */
export interface MFARequired {
  /** Always `true`: complete the sign-in with a TOTP or recovery code. */
  mfa_required: true;
}

/** TOTP enrollment material (the client renders the QR from the URI). */
export interface MFAEnroll {
  /** The shared TOTP secret. */
  secret: string;
  /** `otpauth://` URI for an authenticator app. */
  provisioning_uri: string;
  /** Identifier used to confirm this enrolment challenge. */
  enrollment_id?: string;
}

/** Result of enabling TOTP — the one-time recovery codes, shown once. */
export interface MFAEnableResult {
  /** Whether TOTP is now enabled. */
  enabled: boolean;
  /** One-time recovery codes; they are shown only this once. */
  recovery_codes: string[];
  /** Whether the server recovered a previously completed enrolment. */
  recovered?: boolean;
  /** Whether the security notice was queued for delivery. */
  notification_queued?: boolean;
  /** Delivery state reported for the security notice. */
  security_notice_status?: "sent" | "queued";
}

/** Signed-in account observed from the cookies, with the browser session generation it was read in. */
export interface SessionSnapshot {
  /** The account, or `null` when the cookies carry no valid session. */
  user: User | null;
  /** Session generation at the time of reading; a later transition makes the snapshot stale. */
  epoch: string;
}

/** Confirmation that an address was verified. */
export interface EmailVerified {
  /** Always `true`. */
  email_verified: true;
}

/** Acceptance of a request to resend the verification mail. */
export interface VerificationResend {
  /** Same answer whether or not the address needs verification. */
  status: "verification_if_needed";
}

/** The account preferences after a merge. */
export interface AccountPreferences {
  /** Account preferences after merging the accepted update. */
  preferences: Record<string, unknown>;
}

/** Whether TOTP is enabled. */
export interface MfaStatus {
  /** Whether the caller has TOTP enabled. */
  enabled: boolean;
}

/** The outcome of turning TOTP off. */
export interface MfaDisableResult {
  /** Whether TOTP is still enabled; `false` after success. */
  enabled: boolean;
  /** Whether the MFA change notice was queued for delivery. */
  notification_queued?: boolean;
  /** Delivery state reported for the MFA change notice. */
  security_notice_status?: "sent" | "queued";
}

/** The caller's passkeys. */
export interface PasskeyList {
  /** Every registered passkey; no public-key material is returned. */
  passkeys: PasskeySummary[];
}

/** The outcome of a passwordless signup. */
export interface PasskeySignupResult {
  /** Whether the new account must verify its address before signing in. */
  verification_required: boolean;
  /** Whether the passkey was registered. */
  registered: boolean;
  /** The new passkey's credential identifier. */
  credential_id: string;
  /** The new account. */
  user: User;
}

/** The outcome of registering a passkey. */
export interface PasskeyRegistrationResult {
  /** Whether the passkey was registered. */
  registered: boolean;
  /** Its credential identifier. */
  credential_id: string;
}

/** Acceptance of a passkey recovery request. */
export interface PasskeyRecoveryRequestResult {
  /** The same answer whatever the address, so accounts cannot be enumerated. */
  status: string;
}

/** The outcome of a passkey recovery. */
export interface PasskeyRecoveryResult {
  /** Whether a replacement passkey was enrolled. */
  recovered: boolean;
  /** The replacement passkey's credential identifier. */
  credential_id: string;
}

/** The outcome of removing a passkey. */
export interface PasskeyDeletion {
  /** Whether the passkey was removed. */
  deleted: boolean;
  /** Whether the passkey removal notice was queued for delivery. */
  notification_queued?: boolean;
  /** Delivery state reported for the passkey removal notice. */
  security_notice_status?: "sent" | "queued";
}

/** Narrow a login response to the second-factor challenge. */
export function isMfaRequired(r: AuthResponse | MFARequired): r is MFARequired {
  return (r as MFARequired).mfa_required === true;
}

/** Client methods for the account and session routes, merged into the shared `api` object. */
export const authApi = {
  /** Observe actual cookies after transitions without starting another rotation. */
  sessionSnapshot: () => withRequestDeadline(undefined, (signal) =>
    withSessionLock(async (): Promise<SessionSnapshot> => {
      const response = await requestResponse("/api/v1/auth/me", { signal }, false, true);
      if (!response.ok) {
        discardBody(response);
        if (response.status === 401) return { user: null, epoch: sessionEpoch() };
        throw new Error("Session could not be verified. Retry when connected.");
      }
      return { user: await response.json() as User, epoch: sessionEpoch() };
    })),

  /** Create an unverified account; sign-in waits for the verification mail. */
  register: (email: string, password: string, display_name: string) =>
    request<RegistrationResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, display_name }),
    }),

  /** Sign in with a password; an account with TOTP answers with a second-factor challenge. */
  login: (email: string, password: string, signal?: AbortSignal) =>
    request<AuthResponse | MFARequired>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
      ...(signal ? { signal } : {}),
    }),

  /** Consume a registration verification token and unlock sign-in. */
  verifyEmail: (email: string, token: string) =>
    request<EmailVerified>("/api/v1/auth/email/verify", {
      method: "POST",
      body: JSON.stringify({ email, token }),
    }),

  /** Resend the verification mail; the answer is the same for every address. */
  resendVerification: (email: string) =>
    request<VerificationResend>("/api/v1/auth/email/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  /** Request a new-address proof with a fresh password and full signed-in session. */
  requestEmailChange: (newEmail: string, password: string) =>
    request<EmailChangeRequestResponse>(
      "/api/v1/auth/email/change/request",
      { method: "POST", body: JSON.stringify({ new_email: newEmail, password }) },
      true,
    ),

  /** Confirm the new inbox; the server revokes all old sessions and suspends direct authorities. */
  confirmEmailChange: (newEmail: string, token: string) =>
    request<EmailChangeConfirmationResponse>(
      "/api/v1/auth/email/change/confirm",
      { method: "POST", body: JSON.stringify({ new_email: newEmail, token }) },
      true,
    ),

  /** Request a password-reset mail; the answer is the same for every address. */
  requestPasswordReset: (email: string) =>
    request<PasswordResetRequestResponse>("/api/v1/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  /** Set a new password with a reset token. */
  confirmPasswordReset: (email: string, token: string, password: string) =>
    request<PasswordResetConfirmResponse>("/api/v1/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify({ email, token, password }),
    }),

  /** Merge account preferences (for example the IANA `time_zone`); a bad zone is a 422. */
  updateAccountPreferences: (
    preferences: Record<string, unknown>,
    options?: {
      setIfMissing?: boolean;
      expectedSessionEpoch?: string;
      expectedUserId?: string | null;
      isOwnerActive?: () => boolean;
    },
  ) => {
    const payload = options?.setIfMissing
      ? { preferences, set_if_missing: true }
      : { preferences };
    const send = (locked: boolean, publishLockedRefresh?: PublishSessionTransition) =>
      request<AccountPreferences>(
        "/api/v1/auth/preferences",
        { method: "PATCH", body: JSON.stringify(payload) },
        true,
        locked,
        undefined,
        publishLockedRefresh,
      );
    const expectedEpoch = options?.expectedSessionEpoch;
    if (!expectedEpoch) return send(false);
    const checkActive = (): void => {
      if (
        !sameSessionLineage(expectedEpoch, sessionEpoch()) ||
        (options?.isOwnerActive && !options.isOwnerActive())
      ) {
        throw new StaleSessionError("Account session changed before preference save dispatched");
      }
    };
    checkActive();
    const guarded = async (publishLockedRefresh?: PublishSessionTransition) => {
      checkActive();
      if (options?.expectedUserId) {
        const account = await request<User>(
          "/api/v1/auth/me", {}, true, true, undefined, publishLockedRefresh,
        );
        if (account.id !== options.expectedUserId) {
          throw new StaleSessionError("Account session changed before preference save dispatched");
        }
        checkActive();
      }
      return send(true, publishLockedRefresh);
    };
    if (typeof navigator !== "undefined" && navigator.locks) {
      return withSessionLock((publish) => guarded(publish));
    }
    return guarded();
  },

  /**
   * The current user from the session cookie, observed after any cookie operation another tab
   * already queued.
   */
  me: () => {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return withSessionLock((publish) =>
        request<User>("/api/v1/auth/me", {}, true, true, undefined, publish),
      );
    }
    return request<User>("/api/v1/auth/me", {}, true);
  },

  /** Revoke this session's refresh token and clear the cookies. */
  logout: () => endSession(false),

  /** Revoke every refresh session for the current account and clear this browser. */
  logoutAll: () => endSession(true),

  /** Whether the caller has TOTP enabled. */
  mfaStatus: () => request<MfaStatus>("/api/v1/auth/mfa/status", {}, true),

  /**
   * Begin TOTP enrollment. The password is a fresh proof of possession
   * required by the server before a new second factor may be provisioned.
   */
  mfaEnroll: (password: string) =>
    request<MFAEnroll>(
      "/api/v1/auth/mfa/enroll",
      { method: "POST", body: JSON.stringify({ password }) },
      true,
    ),

  /** Confirm enrollment with a TOTP code; returns one-time recovery codes. */
  mfaEnable: (code: string, enrollmentId?: string) =>
    request<MFAEnableResult>(
      "/api/v1/auth/mfa/enable",
      {
        method: "POST",
        body: JSON.stringify(
          enrollmentId ? { code, enrollment_id: enrollmentId } : { code },
        ),
      },
      true,
    ),

  /** Complete a second-factor login challenge with a TOTP or recovery code. */
  mfaVerify: (code: string, signal?: AbortSignal) =>
    request<AuthResponse>("/api/v1/auth/mfa/verify", {
      method: "POST",
      body: JSON.stringify({ code }),
      ...(signal ? { signal } : {}),
    }),

  /** List the caller's passkeys. No public-key material is returned. */
  passkeys: () => request<PasskeyList>("/api/v1/auth/passkeys", {}, true),

  /** Begin passwordless account signup with a resident passkey. */
  passkeySignupOptions: (email: string, display_name: string) =>
    request<PasskeyCeremony<RegistrationOptionsJson>>("/api/v1/auth/passkeys/signup/options", {
      method: "POST",
      body: JSON.stringify({ email, display_name }),
    }),

  /** Complete passwordless signup and queue email verification. */
  passkeySignupVerify: (
    ceremony_token: string,
    credential: CredentialJson,
    label: string,
  ) =>
    request<PasskeySignupResult>(
      "/api/v1/auth/passkeys/signup/verify",
      { method: "POST", body: JSON.stringify({ ceremony_token, credential, label }) },
    ),

  /** Begin fresh passkey re-authentication before enrolling a backup passkey. */
  passkeyReauthenticationOptions: () =>
    request<PasskeyCeremony<AuthenticationOptionsJson>>(
      "/api/v1/auth/passkeys/reauthentication/options",
      { method: "POST", body: JSON.stringify({}) },
      true,
    ),

  /** Begin registering a passkey using a fresh password or passkey re-auth proof. */
  passkeyRegistrationOptions: (proof: PasskeyRegistrationProof) =>
    request<PasskeyCeremony<RegistrationOptionsJson>>(
      "/api/v1/auth/passkeys/registration/options",
      {
        method: "POST",
        body: JSON.stringify(typeof proof === "string" ? { password: proof } : proof),
      },
      true,
    ),

  /** Hand the authenticator's attestation back with the token that authorised it. */
  passkeyRegistrationVerify: (
    ceremony_token: string,
    credential: CredentialJson,
    label: string,
  ) =>
    request<PasskeyRegistrationResult>(
      "/api/v1/auth/passkeys/registration/verify",
      { method: "POST", body: JSON.stringify({ ceremony_token, credential, label }) },
      true,
    ),

  /** Begin discoverable, conditional-mediation, or email-hinted passkey sign-in. */
  passkeyAuthenticationOptions: (email?: string, signal?: AbortSignal) =>
    request<PasskeyCeremony<AuthenticationOptionsJson>>(
      "/api/v1/auth/passkeys/authentication/options",
      {
        method: "POST",
        body: JSON.stringify(email ? { email } : {}),
        ...(signal ? { signal } : {}),
      },
    ),

  /** Hand the assertion back; a valid one issues the ordinary session. */
  passkeyAuthenticationVerify: (
    ceremony_token: string,
    credential: CredentialJson,
    signal?: AbortSignal,
  ) =>
    request<AuthResponse>("/api/v1/auth/passkeys/authentication/verify", {
      method: "POST",
      body: JSON.stringify({ ceremony_token, credential }),
      ...(signal ? { signal } : {}),
    }),

  /** Queue a verified-email passkey recovery link (non-enumerating). */
  passkeyRecoveryRequest: (email: string) =>
    request<PasskeyRecoveryRequestResult>("/api/v1/auth/passkeys/recovery/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),

  /** Exchange a verified-email recovery proof for replacement passkey options. */
  passkeyRecoveryOptions: (email: string, token: string) =>
    request<PasskeyCeremony<RegistrationOptionsJson>>("/api/v1/auth/passkeys/recovery/options", {
      method: "POST",
      body: JSON.stringify({ email, token }),
    }),

  /** Enrol a replacement passkey via verified-email recovery and rotate sessions. */
  passkeyRecoveryVerify: (
    email: string,
    token: string,
    ceremony_token: string,
    credential: CredentialJson,
    label: string,
  ) =>
    request<PasskeyRecoveryResult>("/api/v1/auth/passkeys/recovery/verify", {
      method: "POST",
      body: JSON.stringify({ email, token, ceremony_token, credential, label }),
    }),

  /** Remove one of the caller's own passkeys after fresh password or passkey reauthentication proof. */
  passkeyDelete: (
    credentialId: string,
    proof: string | { reauth_ceremony_token: string; reauth_credential: CredentialJson },
  ) =>
    request<PasskeyDeletion>(
      `/api/v1/auth/passkeys/${encodeURIComponent(credentialId)}`,
      {
        method: "DELETE",
        body: JSON.stringify(typeof proof === "string" ? { password: proof } : proof),
      },
      true,
    ),

  /** Turn TOTP off (requires a current code). */
  mfaDisable: (code: string) =>
    request<MfaDisableResult>(
      "/api/v1/auth/mfa/disable",
      { method: "POST", body: JSON.stringify({ code }) },
      true,
    ),

  /** Replace one-time MFA recovery codes after password and live TOTP verification. */
  mfaRegenerateRecoveryCodes: (password: string, code: string) =>
    request<MFAEnableResult>(
      "/api/v1/auth/mfa/recovery-codes/regenerate",
      { method: "POST", body: JSON.stringify({ password, code }) },
      true,
    ),
};
