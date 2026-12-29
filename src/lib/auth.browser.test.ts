// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Test of a passkey that the browser refuses, on the real server

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { cdp } from "vitest/browser";
import { api } from "./api";
import { useAuth } from "./auth";
import { PasskeyAbortError, PasskeyError } from "./webauthn";

let authenticatorId = "";

// Nobody is signed in, though the suites share one browser and another one may have left its account.
// The authenticator answers at once and cannot verify its user, so the browser refuses each ceremony.
beforeEach(async () => {
  for (const name of ["fl_access", "fl_csrf"]) await cdp().send("Network.deleteCookies", { name, url: location.origin });
  await cdp().send("WebAuthn.enable", { enableUI: false });
  ({ authenticatorId } = await cdp().send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true,
      isUserVerified: false, automaticPresenceSimulation: true,
    },
  }));
});

afterEach(async () => {
  await cdp().send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
  await cdp().send("WebAuthn.disable");
});

/** Ask the real server for options, let the browser refuse them, and return what the caller learns. */
async function refused(mediation?: "conditional"): Promise<unknown> {
  const { result, unmount } = renderHook(() => useAuth());
  await waitFor(() => expect(result.current.hydrated).toBe(true));
  expect(result.current.user).toBeNull();
  let reason: unknown;
  await act(async () => {
    reason = await result.current.signInWithPasskey(undefined, mediation && { mediation }).catch((error: unknown) => error);
  });
  expect(result.current.user).toBeNull();
  unmount();
  return reason;
}

it("treats a background offer that the browser refused as one nobody took", async () => {
  expect(await refused("conditional")).toBeInstanceOf(PasskeyAbortError);
});

it("reports the refusal of a sign-in that somebody started", async () => {
  const reason = await refused();
  expect(reason).toBeInstanceOf(PasskeyError);
  expect(reason).not.toBeInstanceOf(PasskeyAbortError);
  expect(reason).toHaveProperty("message", "Passkey sign-in was cancelled or refused.");
});

it("reports a passkey from the background offer that the server does not know", async () => {
  const { options } = await api.passkeyAuthenticationOptions();
  const { privateKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]) as CryptoKeyPair;
  const key = new Uint8Array(await crypto.subtle.exportKey("pkcs8", privateKey));
  await cdp().send("WebAuthn.addCredential", {
    authenticatorId,
    credential: {
      credentialId: btoa("a passkey of nobody"), isResidentCredential: true, rpId: options.rpId,
      privateKey: btoa(String.fromCharCode(...key)), userHandle: btoa("nobody"), signCount: 0,
    },
  });
  await cdp().send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: true });
  expect(await refused("conditional")).toMatchObject({ status: 401 });
});
