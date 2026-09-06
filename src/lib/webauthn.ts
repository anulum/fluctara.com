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
//
// `PublicKeyCredential.parseCreationOptionsFromJSON` and `toJSON` would do this
// natively, but they are recent, unevenly shipped, and absent under the test
// environment. Converting explicitly is portable and is what the tests can hold.

/** A ceremony the browser refused, or one this browser cannot run at all. */
export class PasskeyError extends Error {}

/**
 * Decode a base64url string into bytes.
 *
 * Strict on purpose: a padded, whitespace-padded or otherwise malformed value is
 * rejected rather than silently decoded to the wrong bytes. A challenge decoded
 * wrongly does not fail here — it fails at the server as an invalid signature,
 * which is a far harder thing to diagnose.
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
  id: string;
  type: string;
  transports?: string[];
}

/**
 * Registration options exactly as the server serialises them.
 *
 * Written out rather than left open with an index signature: the fields are what
 * `options_to_json` emits, and stating them lets the compiler check that what is
 * handed to the browser is a complete creation request rather than a cast that
 * happens to have the right shape today.
 */
export interface RegistrationOptionsJson {
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  challenge: string;
  pubKeyCredParams: { type: "public-key"; alg: number }[];
  timeout?: number;
  excludeCredentials?: CredentialDescriptorJson[];
  authenticatorSelection?: {
    authenticatorAttachment?: AuthenticatorAttachment;
    residentKey?: ResidentKeyRequirement;
    requireResidentKey?: boolean;
    userVerification?: UserVerificationRequirement;
  };
  attestation?: AttestationConveyancePreference;
  hints?: string[];
}

/** Authentication options exactly as the server serialises them. */
export interface AuthenticationOptionsJson {
  challenge: string;
  timeout?: number;
  rpId?: string;
  allowCredentials?: CredentialDescriptorJson[];
  userVerification?: UserVerificationRequirement;
  hints?: string[];
}

/** The credential JSON the server's verification endpoints read. */
export type CredentialJson = Record<string, unknown>;

/**
 * Re-key one descriptor list from the server's JSON into the browser's shape.
 *
 * `transports` is omitted rather than set to `undefined` when the server sent
 * none: the two are the same at run time and are not the same to a type checker,
 * and an absent hint is what "no transports recorded" means.
 */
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
 * Deliberately not a platform-authenticator check: a security key over USB is a
 * passkey the server accepts, and refusing it because no built-in authenticator
 * exists would lock out exactly the users who took the most care.
 *
 * @returns True when the WebAuthn API is present.
 */
export function passkeysSupported(): boolean {
  return typeof window !== "undefined"
    && typeof window.PublicKeyCredential === "function"
    && typeof navigator?.credentials?.create === "function";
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
    // A dismissed prompt and a rejected authenticator are the same to us: no
    // credential was created. The browser's own message is not surfaced, because
    // it names authenticators and platforms the user did not ask us to discuss.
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
      // The server records these so a later ceremony can hint the same route.
      transports: typeof response.getTransports === "function" ? response.getTransports() : [],
    },
  };
}

/**
 * Ask the authenticator to assert an existing credential.
 *
 * @param options - The authentication options the server issued, unmodified.
 * @returns The assertion, keyed as the server's verification endpoint reads it.
 * @throws PasskeyError when the browser cannot run the ceremony, the user
 * dismisses it, or no credential is asserted.
 */
export async function assertPasskey(options: AuthenticationOptionsJson): Promise<CredentialJson> {
  if (!passkeysSupported()) throw new PasskeyError("This browser does not support passkeys.");
  let credential: Credential | null;
  try {
    credential = await navigator.credentials.get({
      publicKey: {
        ...options,
        challenge: fromBase64Url(options.challenge),
        allowCredentials: descriptors(options.allowCredentials),
      },
    });
  } catch {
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
