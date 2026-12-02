// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — WebAuthn ceremony translation, browser side
//
// The server speaks the WebAuthn JSON dialect: challenges and credential
// identifiers are base64url strings. The browser API speaks ArrayBuffers. This
// module is the translation between them and nothing else — it holds no policy,
// makes no network call, and decides nothing about whether a ceremony should
// happen. What is admissible is the server's to say, and it says it by refusing
// to verify.

/** A ceremony the browser refused, or one this browser cannot run at all. */
export class PasskeyError extends Error {}

/** Raised when a pending passkey ceremony was cancelled by an AbortSignal. */
export class PasskeyAbortError extends PasskeyError {}

/**
 * Decode a base64url string into bytes.
 *
 * @param value - base64url text, unpadded, as the WebAuthn JSON dialect uses.
 * @returns The decoded bytes.
 * @throws PasskeyError when the input is not well-formed base64url.
 */
export function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]*$/.test(value)) {
    throw new PasskeyError("Malformed credential data.");
  }
  const padded = value.replace(/-/g, "+").replace(/_/g, "/")
    + "=".repeat((4 - (value.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new PasskeyError("Malformed credential data.");
  }
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/**
 * Encode bytes as an unpadded base64url string.
 *
 * @param buffer - The bytes to encode.
 * @returns base64url text, with no `=` padding.
 */
export function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** One credential the server already knows about, as its options list it. */
interface CredentialDescriptorJson {
  /** Credential identifier encoded as unpadded base64url. */
  id: string;
  /** Credential kind supplied by the server; WebAuthn uses public-key. */
  type: string;
  /** Authenticator transport hints, if recorded at registration. */
  transports?: string[];
}

/** Registration options serialised by the server and converted to browser buffers. */
export interface RegistrationOptionsJson {
  /** Relying party whose origin the authenticator will bind to. */
  rp: {
    /** Relying-party domain, without scheme or port. */
    id: string;
    /** Human-readable relying-party name. */
    name: string;
  };
  /** Account handle and labels presented during credential creation. */
  user: {
    /** Opaque account handle encoded as unpadded base64url. */
    id: string;
    /** Account name used to distinguish credentials. */
    name: string;
    /** Human-readable account label. */
    displayName: string;
  };
  /** Single-use server challenge encoded as unpadded base64url. */
  challenge: string;
  /** Allowed credential types and COSE signature algorithms, in preference order. */
  pubKeyCredParams: {
    /** WebAuthn public-key credential kind. */
    type: "public-key";
    /** COSE algorithm identifier accepted by the server. */
    alg: number;
  }[];
  /** Suggested ceremony timeout in milliseconds. */
  timeout?: number;
  /** Existing credentials that must not be registered again. */
  excludeCredentials?: CredentialDescriptorJson[];
  /** Server constraints on credential storage and local user verification. */
  authenticatorSelection?: {
    /** Restrict to a platform or cross-platform authenticator when present. */
    authenticatorAttachment?: AuthenticatorAttachment;
    /** Preference or requirement for a discoverable credential. */
    residentKey?: ResidentKeyRequirement;
    /** Legacy equivalent of requiring a discoverable credential. */
    requireResidentKey?: boolean;
    /** Required, preferred or discouraged authenticator-side user verification. */
    userVerification?: UserVerificationRequirement;
  };
  /** Requested attestation conveyance; omitted means the browser default. */
  attestation?: AttestationConveyancePreference;
  /** Browser UI hints; these do not replace server verification policy. */
  hints?: string[];
}

/** Authentication options exactly as the server serialises them. */
export interface AuthenticationOptionsJson {
  /** Single-use server challenge encoded as unpadded base64url. */
  challenge: string;
  /** Suggested ceremony timeout in milliseconds. */
  timeout?: number;
  /** Relying-party domain for the assertion. */
  rpId?: string;
  /** Credentials allowed by this ceremony; empty for discoverable credentials. */
  allowCredentials?: CredentialDescriptorJson[];
  /** Authenticator-side user-verification requirement. */
  userVerification?: UserVerificationRequirement;
  /** Browser UI hints; these confer no authentication authority. */
  hints?: string[];
}

/** Optional browser mediation and cancellation controls for assertions. */
export interface AssertPasskeyOptions {
  /** Browser mediation mode (for example `"conditional"` for autofill UI). */
  mediation?: CredentialMediationRequirement;
  /** Signal that cancels a pending conditional or interactive ceremony. */
  signal?: AbortSignal;
}

/** The credential JSON the server's verification endpoints read. */
export type CredentialJson = Record<string, unknown>;

function descriptors(list: CredentialDescriptorJson[] | undefined): PublicKeyCredentialDescriptor[] {
  return (list ?? []).map((item) => {
    const descriptor: PublicKeyCredentialDescriptor = {
      id: fromBase64Url(item.id),
      type: "public-key",
    };
    return item.transports === undefined
      ? descriptor
      : { ...descriptor, transports: item.transports as AuthenticatorTransport[] };
  });
}

/**
 * Report whether this browser can run a passkey ceremony at all.
 *
 * @returns True when the WebAuthn API is present.
 */
export function passkeysSupported(): boolean {
  return typeof window !== "undefined"
    && typeof window.PublicKeyCredential === "function"
    && typeof navigator?.credentials?.create === "function";
}

/**
 * Report whether this browser supports WebAuthn conditional mediation (autofill).
 *
 * @returns Promise resolving to true when conditional passkey UI is supported.
 */
export async function conditionalMediationSupported(): Promise<boolean> {
  if (!passkeysSupported()) return false;
  const check = window.PublicKeyCredential.isConditionalMediationAvailable;
  if (typeof check !== "function") return false;
  try {
    return Boolean(await check());
  } catch {
    return false;
  }
}

/**
 * Ask the authenticator to create a credential for the server's options.
 *
 * @param options - The registration options the server issued, unmodified.
 * @returns The attestation, keyed as the server's verification endpoint reads it.
 * @throws PasskeyError when the browser cannot run the ceremony, the user
 * dismisses it, or the authenticator returns nothing.
 */
export async function createPasskey(options: RegistrationOptionsJson): Promise<CredentialJson> {
  if (!passkeysSupported()) throw new PasskeyError("This browser does not support passkeys.");
  let credential: Credential | null;
  try {
    credential = await navigator.credentials.create({
      publicKey: {
        ...options,
        challenge: fromBase64Url(options.challenge),
        user: { ...options.user, id: fromBase64Url(options.user.id) },
        excludeCredentials: descriptors(options.excludeCredentials),
      },
    });
  } catch (error) {
    throw new PasskeyError(
      error instanceof DOMException && error.name === "InvalidStateError"
        ? "This device already has a passkey for your account."
        : "Passkey setup was cancelled or refused.",
    );
  }
  if (credential === null) throw new PasskeyError("Passkey setup was cancelled or refused.");
  const attestation = credential as PublicKeyCredential;
  const response = attestation.response as AuthenticatorAttestationResponse;
  return {
    id: attestation.id,
    rawId: toBase64Url(attestation.rawId),
    type: attestation.type,
    authenticatorAttachment: attestation.authenticatorAttachment ?? undefined,
    clientExtensionResults: attestation.getClientExtensionResults(),
    response: {
      clientDataJSON: toBase64Url(response.clientDataJSON),
      attestationObject: toBase64Url(response.attestationObject),
      transports: typeof response.getTransports === "function" ? response.getTransports() : [],
    },
  };
}

/**
 * Ask the authenticator to assert an existing credential.
 *
 * @param options - The authentication options the server issued, unmodified.
 * @param requestOptions - Optional mediation mode and abort signal.
 * @returns The assertion, keyed as the server's verification endpoint reads it.
 * @throws PasskeyAbortError when cancelled via `requestOptions.signal`.
 * @throws PasskeyError when the browser cannot run the ceremony, the user
 * dismisses it, or no credential is asserted.
 */
export async function assertPasskey(
  options: AuthenticationOptionsJson,
  requestOptions?: AssertPasskeyOptions,
): Promise<CredentialJson> {
  if (!passkeysSupported()) throw new PasskeyError("This browser does not support passkeys.");
  const request: CredentialRequestOptions = {
    publicKey: {
      ...options,
      challenge: fromBase64Url(options.challenge),
      allowCredentials: descriptors(options.allowCredentials),
    },
  };
  if (requestOptions?.mediation !== undefined) request.mediation = requestOptions.mediation;
  if (requestOptions?.signal !== undefined) request.signal = requestOptions.signal;
  let credential: Credential | null;
  try {
    credential = await navigator.credentials.get(request);
  } catch (error) {
    if (
      requestOptions?.signal?.aborted
      || (error instanceof DOMException && error.name === "AbortError")
    ) {
      throw new PasskeyAbortError("Passkey sign-in was cancelled.");
    }
    throw new PasskeyError("Passkey sign-in was cancelled or refused.");
  }
  if (credential === null) throw new PasskeyError("Passkey sign-in was cancelled or refused.");
  const assertion = credential as PublicKeyCredential;
  const response = assertion.response as AuthenticatorAssertionResponse;
  return {
    id: assertion.id,
    rawId: toBase64Url(assertion.rawId),
    type: assertion.type,
    authenticatorAttachment: assertion.authenticatorAttachment ?? undefined,
    clientExtensionResults: assertion.getClientExtensionResults(),
    response: {
      clientDataJSON: toBase64Url(response.clientDataJSON),
      authenticatorData: toBase64Url(response.authenticatorData),
      signature: toBase64Url(response.signature),
      userHandle: response.userHandle === null ? null : toBase64Url(response.userHandle),
    },
  };
}
