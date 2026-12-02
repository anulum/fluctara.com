// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — WebAuthn ceremony translation tests
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertPasskey,
  conditionalMediationSupported,
  createPasskey,
  PasskeyAbortError,
  fromBase64Url,
  passkeysSupported,
  PasskeyError,
  toBase64Url,
} from "./webauthn";
import type { AuthenticationOptionsJson, RegistrationOptionsJson } from "./webauthn";

/** Bytes as an ArrayBuffer, the shape the browser hands back. */
function buffer(...values: number[]): ArrayBuffer {
  return new Uint8Array(values).buffer;
}

/** Registration options in the exact shape the server serialises. */
function registrationOptions(
  overrides: Partial<RegistrationOptionsJson> = {},
): RegistrationOptionsJson {
  return {
    rp: { id: "fluctara.test", name: "Fluctara" },
    user: { id: "dXNlci0x", name: "a@b.test", displayName: "A" },
    challenge: "Y2hhbGxlbmdl",
    pubKeyCredParams: [{ type: "public-key", alg: -7 }],
    timeout: 60_000,
    excludeCredentials: [{ id: "ZXhpc3Rpbmc", type: "public-key", transports: ["internal"] }],
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    attestation: "none",
    ...overrides,
  };
}

/** Authentication options in the exact shape the server serialises. */
function authenticationOptions(
  overrides: Partial<AuthenticationOptionsJson> = {},
): AuthenticationOptionsJson {
  return { challenge: "Y2hhbGxlbmdl", rpId: "fluctara.test", userVerification: "required",
    ...overrides };
}

/**
 * Install a credentials container that records what it was given.
 *
 * @param outcome - What `create`/`get` should do.
 * @returns The recorded request, filled in once the ceremony runs.
 */
function stubCredentials(outcome: { credential?: unknown; reject?: unknown }) {
  const seen: { publicKey?: PublicKeyCredentialCreationOptions } = {};
  const handler = vi.fn((request: CredentialCreationOptions) => {
    seen.publicKey = request.publicKey;
    if (outcome.reject !== undefined) return Promise.reject(outcome.reject);
    return Promise.resolve(outcome.credential ?? null);
  });
  vi.stubGlobal("PublicKeyCredential", function PublicKeyCredentialStub() {});
  vi.stubGlobal("navigator", { credentials: { create: handler, get: handler } });
  return seen;
}

/** An attestation shaped as the browser returns one. */
function attestation() {
  return {
    id: "Y3JlZA",
    rawId: buffer(99, 114, 101, 100),
    type: "public-key",
    authenticatorAttachment: "platform",
    getClientExtensionResults: () => ({}),
    response: {
      clientDataJSON: buffer(1, 2, 3),
      attestationObject: buffer(4, 5, 6),
      getTransports: () => ["internal", "hybrid"],
    },
  };
}

/** An assertion shaped as the browser returns one. */
function assertion(userHandle: ArrayBuffer | null = buffer(7, 8)) {
  return {
    id: "Y3JlZA",
    rawId: buffer(99, 114, 101, 100),
    type: "public-key",
    authenticatorAttachment: "cross-platform",
    getClientExtensionResults: () => ({}),
    response: {
      clientDataJSON: buffer(1, 2, 3),
      authenticatorData: buffer(4, 5, 6),
      signature: buffer(9, 10),
      userHandle,
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("base64url", () => {
  it("round-trips arbitrary bytes", () => {
    const bytes = new Uint8Array(256).map((_, index) => index);
    expect(Array.from(fromBase64Url(toBase64Url(bytes.buffer)))).toEqual(Array.from(bytes));
  });

  it("emits no padding, which the WebAuthn JSON dialect does not use", () => {
    expect(toBase64Url(buffer(1))).not.toContain("=");
    expect(toBase64Url(buffer(1, 2))).not.toContain("=");
  });

  it("uses the URL alphabet in both directions", () => {
    // 0xFB 0xFF encodes to "-_8" only under the URL alphabet; standard base64
    // gives "+/8", and a decoder that accepted both would accept a value the
    // server never produced.
    expect(toBase64Url(buffer(0xfb, 0xff))).toBe("-_8");
    expect(Array.from(fromBase64Url("-_8"))).toEqual([0xfb, 0xff]);
  });

  it("refuses input that is not well-formed base64url", () => {
    // Decoded wrongly, a challenge does not fail here — it fails at the server
    // as an invalid signature, which is far harder to diagnose.
    for (const value of ["a+b", "a/b", "abc=", "a b", "é"]) {
      expect(() => fromBase64Url(value)).toThrow(PasskeyError);
    }
  });

  it("accepts the empty string, which encodes no bytes", () => {
    expect(fromBase64Url("")).toHaveLength(0);
  });

  it("refuses a length no base64url value can have", () => {
    // Every character is legal and the value is still impossible: base64 encodes
    // in four-character groups, and a single leftover character is not one.
    expect(() => fromBase64Url("a")).toThrow(PasskeyError);
    expect(() => fromBase64Url("abcde")).toThrow(PasskeyError);
  });
});

describe("support detection", () => {
  it("is false where the API is absent", () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    expect(passkeysSupported()).toBe(false);
  });

  it("is false where the credentials container cannot create", () => {
    vi.stubGlobal("PublicKeyCredential", function Stub() {});
    vi.stubGlobal("navigator", { credentials: {} });
    expect(passkeysSupported()).toBe(false);
  });

  it("does not require a platform authenticator", () => {
    // A security key over USB is a passkey the server accepts. Requiring a
    // built-in authenticator would lock out the users who took the most care.
    stubCredentials({ credential: attestation() });
    expect(passkeysSupported()).toBe(true);
  });
});

describe("registration", () => {
  it("decodes every identifier the server sent as base64url", async () => {
    const seen = stubCredentials({ credential: attestation() });
    await createPasskey(registrationOptions());
    const publicKey = seen.publicKey!;
    expect(Array.from(new Uint8Array(publicKey.challenge as ArrayBuffer)))
      .toEqual(Array.from(fromBase64Url("Y2hhbGxlbmdl")));
    expect(Array.from(new Uint8Array(publicKey.user.id as ArrayBuffer)))
      .toEqual(Array.from(fromBase64Url("dXNlci0x")));
    expect(Array.from(new Uint8Array(publicKey.excludeCredentials![0].id as ArrayBuffer)))
      .toEqual(Array.from(fromBase64Url("ZXhpc3Rpbmc")));
  });

  it("forwards the server's policy untouched", () => {
    // The client holds no policy. Weakening user verification or the resident-key
    // requirement here would be the client quietly deciding what the server had
    // already decided.
    const seen = stubCredentials({ credential: attestation() });
    return createPasskey(registrationOptions()).then(() => {
      expect(seen.publicKey!.authenticatorSelection).toEqual({
        residentKey: "required",
        userVerification: "required",
      });
      expect(seen.publicKey!.attestation).toBe("none");
      expect(seen.publicKey!.rp).toEqual({ id: "fluctara.test", name: "Fluctara" });
    });
  });

  it("returns the attestation keyed as the server reads it", async () => {
    stubCredentials({ credential: attestation() });
    const credential = await createPasskey(registrationOptions());
    expect(credential).toEqual({
      id: "Y3JlZA",
      rawId: "Y3JlZA",
      type: "public-key",
      authenticatorAttachment: "platform",
      clientExtensionResults: {},
      response: {
        clientDataJSON: "AQID",
        attestationObject: "BAUG",
        transports: ["internal", "hybrid"],
      },
    });
  });

  it("sends no transports where the browser reports none", async () => {
    const credential = attestation();
    delete (credential.response as { getTransports?: unknown }).getTransports;
    stubCredentials({ credential });
    const result = await createPasskey(registrationOptions());
    expect((result.response as { transports: string[] }).transports).toEqual([]);
  });

  it("omits an absent transport hint rather than sending undefined", async () => {
    const seen = stubCredentials({ credential: attestation() });
    await createPasskey(registrationOptions({
      excludeCredentials: [{ id: "ZXhpc3Rpbmc", type: "public-key" }],
    }));
    expect("transports" in seen.publicKey!.excludeCredentials![0]).toBe(false);
  });

  it("names the one refusal a user can act on", async () => {
    stubCredentials({ reject: new DOMException("exists", "InvalidStateError") });
    await expect(createPasskey(registrationOptions()))
      .rejects.toThrow("This device already has a passkey for your account.");
  });

  it("does not repeat the browser's own message for any other refusal", async () => {
    // Those messages name authenticators and platforms the user did not ask us
    // to discuss, and they are not ours to relay.
    stubCredentials({ reject: new DOMException("NotAllowedError: user cancelled") });
    await expect(createPasskey(registrationOptions()))
      .rejects.toThrow("Passkey setup was cancelled or refused.");
  });

  it("treats a null credential as a refusal", async () => {
    stubCredentials({ credential: null });
    await expect(createPasskey(registrationOptions())).rejects.toThrow(PasskeyError);
  });

  it("omits an attachment the browser did not report", async () => {
    // Browsers may return null here; sending null would assert a fact about the
    // authenticator that nobody established.
    const credential = { ...attestation(), authenticatorAttachment: null };
    stubCredentials({ credential });
    const result = await createPasskey(registrationOptions());
    expect(result.authenticatorAttachment).toBeUndefined();
  });

  it("refuses to start where the browser has no WebAuthn", async () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    await expect(createPasskey(registrationOptions()))
      .rejects.toThrow("This browser does not support passkeys.");
  });
});

describe("authentication", () => {
  it("decodes the challenge and any allowed credential", async () => {
    const seen = stubCredentials({ credential: assertion() });
    await assertPasskey(authenticationOptions({
      allowCredentials: [{ id: "ZXhpc3Rpbmc", type: "public-key" }],
    }));
    const publicKey = seen.publicKey! as unknown as PublicKeyCredentialRequestOptions;
    expect(Array.from(new Uint8Array(publicKey.challenge as ArrayBuffer)))
      .toEqual(Array.from(fromBase64Url("Y2hhbGxlbmdl")));
    expect(Array.from(new Uint8Array(publicKey.allowCredentials![0].id as ArrayBuffer)))
      .toEqual(Array.from(fromBase64Url("ZXhpc3Rpbmc")));
  });

  it("sends an empty allow list where the server named no credential", async () => {
    // A discoverable-credential ceremony must not be narrowed by the client, and
    // an allow list built from nothing would enumerate nothing.
    const seen = stubCredentials({ credential: assertion() });
    await assertPasskey(authenticationOptions());
    expect((seen.publicKey! as unknown as PublicKeyCredentialRequestOptions).allowCredentials)
      .toEqual([]);
  });

  it("returns the assertion keyed as the server reads it", async () => {
    stubCredentials({ credential: assertion() });
    expect(await assertPasskey(authenticationOptions())).toEqual({
      id: "Y3JlZA",
      rawId: "Y3JlZA",
      type: "public-key",
      authenticatorAttachment: "cross-platform",
      clientExtensionResults: {},
      response: {
        clientDataJSON: "AQID",
        authenticatorData: "BAUG",
        signature: "CQo",
        userHandle: "Bwg",
      },
    });
  });

  it("carries a null user handle as null, not as an empty string", async () => {
    // The two are different to the server: absent, versus a handle of no bytes.
    stubCredentials({ credential: assertion(null) });
    const credential = await assertPasskey(authenticationOptions());
    expect((credential.response as { userHandle: string | null }).userHandle).toBeNull();
  });

  it("omits an attachment the browser did not report", async () => {
    const credential = { ...assertion(), authenticatorAttachment: null };
    stubCredentials({ credential });
    expect((await assertPasskey(authenticationOptions())).authenticatorAttachment)
      .toBeUndefined();
  });

  it("treats a null credential as a refusal", async () => {
    stubCredentials({ credential: null });
    await expect(assertPasskey(authenticationOptions())).rejects.toThrow(PasskeyError);
  });

  it("reports a refusal without relaying the browser's message", async () => {
    stubCredentials({ reject: new DOMException("NotAllowedError") });
    await expect(assertPasskey(authenticationOptions()))
      .rejects.toThrow("Passkey sign-in was cancelled or refused.");
  });

  it("refuses to start where the browser has no WebAuthn", async () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    await expect(assertPasskey(authenticationOptions()))
      .rejects.toThrow("This browser does not support passkeys.");
  });
});


describe("conditional mediation and abort handling", () => {
  it("reports true when the browser supports conditional mediation", async () => {
    const pkc = Object.assign(function Stub() {}, {
      isConditionalMediationAvailable: vi.fn().mockResolvedValue(true),
    });
    vi.stubGlobal("PublicKeyCredential", pkc);
    vi.stubGlobal("navigator", { credentials: { create: vi.fn(), get: vi.fn() } });
    expect(await conditionalMediationSupported()).toBe(true);
  });

  it("reports false when WebAuthn, the check, or the platform check fails", async () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    expect(await conditionalMediationSupported()).toBe(false);

    vi.stubGlobal("PublicKeyCredential", function Stub() {});
    vi.stubGlobal("navigator", { credentials: { create: vi.fn(), get: vi.fn() } });
    expect(await conditionalMediationSupported()).toBe(false);

    const failing = Object.assign(function Stub() {}, {
      isConditionalMediationAvailable: vi.fn().mockRejectedValue(new Error("blocked")),
    });
    vi.stubGlobal("PublicKeyCredential", failing);
    expect(await conditionalMediationSupported()).toBe(false);
  });

  it("forwards mediation and abort signal and maps AbortError to PasskeyAbortError", async () => {
    const controller = new AbortController();
    const seen: CredentialRequestOptions[] = [];
    const get = vi.fn((req: CredentialRequestOptions) => {
      seen.push(req);
      return Promise.reject(new DOMException("aborted", "AbortError"));
    });
    vi.stubGlobal("PublicKeyCredential", function Stub() {});
    vi.stubGlobal("navigator", { credentials: { create: vi.fn(), get } });
    await expect(
      assertPasskey(authenticationOptions(), {
        mediation: "conditional",
        signal: controller.signal,
      }),
    ).rejects.toThrow(PasskeyAbortError);
    expect(seen[0].mediation).toBe("conditional");
    expect(seen[0].signal).toBe(controller.signal);

    controller.abort();
    const getAfterAbort = vi.fn(() => Promise.reject(new Error("cancelled")));
    vi.stubGlobal("navigator", { credentials: { create: vi.fn(), get: getAfterAbort } });
    await expect(
      assertPasskey(authenticationOptions(), { signal: controller.signal }),
    ).rejects.toThrow(PasskeyAbortError);
  });
});
