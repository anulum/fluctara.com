// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Static client-side Ed25519 Resonance Card verifier page (/verify/card) tests
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CARD_TOKEN_PREFIX,
  RESONANCE_CARD_KEYS_SCHEMA_V1,
  RESONANCE_CARD_SCHEMA_V1,
} from "@/lib/cymatics/resonance-card";
import VerifyResonanceCardPage from "./page";

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function makeCrc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let j = 0; j < 8; j++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, makeCrc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

async function makeSignedFixtures(overrides: Record<string, unknown> = {}) {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const rawPub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const publicKeyB64 = toBase64Url(rawPub);
  const payload = {
    v: 1,
    id: "0123456789abcdef",
    kid: "k1",
    p: "Schumann 7.83 Hz Study",
    ev: "artistic",
    d: 900,
    k: "scpn",
    pal: "scpn",
    at: "2026-11-27T09:00:00Z",
    note: "Verified offline",
    ...overrides,
  };
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, payloadBytes));
  const token = `${CARD_TOKEN_PREFIX}.${toBase64Url(payloadBytes)}.${toBase64Url(sig)}`;
  const keySet = {
    schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
    keys: [{ key_id: "k1", public_key_base64url: publicKeyB64 }],
    revoked_key_ids: [] as string[],
  };
  const enc = new TextEncoder();
  const env = JSON.stringify({ schema_version: RESONANCE_CARD_SCHEMA_V1, verification_token: token, payload });
  const kw = enc.encode("Fluctara resonance-card");
  const body = enc.encode(env);
  const tData = new Uint8Array(kw.length + 1 + body.length);
  tData.set(kw, 0);
  tData.set(body, kw.length + 1);
  const sigBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const c1 = pngChunk("IHDR", new Uint8Array(13));
  const c2 = pngChunk("tEXt", tData);
  const c3 = pngChunk("IEND", new Uint8Array(0));
  const pngBytes = new Uint8Array(sigBytes.length + c1.length + c2.length + c3.length);
  pngBytes.set(sigBytes, 0);
  pngBytes.set(c1, sigBytes.length);
  pngBytes.set(c2, sigBytes.length + c1.length);
  pngBytes.set(c3, sigBytes.length + c1.length + c2.length);
  return { token, keySet, pngBytes };
}

afterEach(() => {
  cleanup();
  window.location.hash = "";
  vi.restoreAllMocks();
});

describe("VerifyResonanceCardPage", () => {
  it("auto-verifies a signed token from the #c= URL fragment without transmitting it to any server", async () => {
    const { token, keySet } = await makeSignedFixtures();
    window.location.hash = `#c=${token}`;
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(keySet), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<VerifyResonanceCardPage />);

    await waitFor(() => {
      expect(screen.getByTestId("card-verification-result")).toHaveAttribute("data-valid", "true");
    });
    expect(screen.getByText("Signature Verified Against Published Key Set")).toBeVisible();
    expect(screen.getByTestId("card-verification-scope").textContent).toMatch(
      /published server key set and revocation list fetched without credentials/i,
    );
    expect(screen.getByText(/Same-origin browser requests for the page document/i)).toBeVisible();
    expect(screen.getByText("Schumann 7.83 Hz Study")).toBeVisible();
    expect(screen.getByText("Verified offline")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).not.toContain(token);
  });

  it("refuses revoked kids, supports offline JSON key override, and verifies raw PNG uploads", async () => {
    const { token, keySet, pngBytes } = await makeSignedFixtures({ d: 45 });
    const revokedSet = { ...keySet, revoked_key_ids: ["k1"] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(revokedSet), { status: 200 })));

    render(<VerifyResonanceCardPage />);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));

    const tokenBox = screen.getByLabelText("Verification token or URL");
    fireEvent.change(tokenBox, { target: { value: token } });
    fireEvent.click(screen.getByRole("button", { name: "Verify token" }));

    await waitFor(() => {
      expect(screen.getByTestId("card-verification-result")).toHaveAttribute("data-valid", "false");
    });
    expect(screen.getByText(/revoked/i)).toBeVisible();

    // Override with valid offline key set JSON and verify raw PNG file.
    const manualKeys = screen.getByLabelText("Offline key set JSON");
    fireEvent.change(manualKeys, { target: { value: JSON.stringify(keySet) } });
    const fileInput = screen.getByLabelText("Verify raw PNG file");
    const pngFile = new File([pngBytes], "card.png", { type: "image/png" });
    Object.defineProperty(pngFile, "arrayBuffer", {
      value: async () => pngBytes.buffer.slice(pngBytes.byteOffset, pngBytes.byteOffset + pngBytes.byteLength),
    });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    await waitFor(() => {
      expect(screen.getByTestId("card-verification-result")).toHaveAttribute("data-valid", "true");
    });
    expect(screen.getByText("Signature Verified Against Imported Key Set (Offline)")).toBeVisible();
    expect(screen.getByTestId("card-verification-scope").textContent).toMatch(
      /current online key revocation status is unavailable/i,
    );
    expect(screen.getByTestId("card-verification-scope").textContent).toMatch(
      /authenticates the canonical signed card metadata payload bytes only/i,
    );
    expect(screen.getByTestId("card-verification-scope").textContent).toMatch(
      /PNG chunk CRC-32 checksums passed independently/i,
    );
    expect(screen.getByText(/45 s/)).toBeVisible();

    // Empty file selection is a safe no-op.
    fireEvent.change(fileInput, { target: { files: [] } });
  });

  it("surfaces clear errors when public key loading fails or manual override JSON is invalid", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline")));

    render(<VerifyResonanceCardPage />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("offline");
    });

    fireEvent.change(screen.getByLabelText("Verification token or URL"), {
      target: { value: "FLC1.a.b" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify token" }));
    expect(screen.getByRole("alert").textContent).toMatch(/valid Resonance Card public key set/i);

    fireEvent.change(screen.getByLabelText("Offline key set JSON"), { target: { value: "{bad" } });
    const fileInput = screen.getByLabelText("Verify raw PNG file");
    const pngFile = new File([new Uint8Array([1, 2, 3])], "bad.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });
    expect(screen.getByRole("alert").textContent).toMatch(/valid Resonance Card public key set/i);
  });
});
