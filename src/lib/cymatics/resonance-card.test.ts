// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Client-side Ed25519 Resonance Card verifier, PNG chunk parser & PII guard tests
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultStudy } from "./contracts";
import {
  CARD_TOKEN_PREFIX,
  RESONANCE_CARD_KEYS_SCHEMA_V1,
  RESONANCE_CARD_SCHEMA_V1,
  extractTokenFromInput,
  fetchResonanceCardKeys,
  mintResonanceCard,
  parseResonanceCardKeySet,
  scanPrivateFields,
  verifyResonanceCardPng,
  verifyResonanceCardToken,
  type ResonanceCardKeySet,
  type ResonanceCardPayload,
} from "./resonance-card";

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

function buildPng(chunks: readonly Uint8Array[]): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const total = sig.length + chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  out.set(sig, 0);
  let pos = sig.length;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

async function generateEd25519Keypair(): Promise<{
  privateKey: CryptoKey;
  publicKeyB64: string;
}> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const rawPub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { privateKey: pair.privateKey, publicKeyB64: toBase64Url(rawPub) };
}

async function signCardPayload(
  payload: Record<string, unknown>,
  privateKey: CryptoKey,
): Promise<string> {
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, privateKey, payloadBytes));
  return `${CARD_TOKEN_PREFIX}.${toBase64Url(payloadBytes)}.${toBase64Url(sig)}`;
}

function samplePayload(overrides: Partial<ResonanceCardPayload> = {}): ResonanceCardPayload {
  return {
    v: 1,
    id: "0123456789abcdef",
    kid: "k1",
    p: "Solfeggio 528 Hz Chladni Study",
    ev: "artistic",
    d: 900,
    k: "scpn",
    pal: "scpn",
    at: "2026-11-27T09:00:00Z",
    note: "Non-private cymatic visual study",
    ...overrides,
  };
}

function buildCardPng(envelopeJson: string, itxtJson: string = envelopeJson): Uint8Array {
  const enc = new TextEncoder();
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 4, false);
  new DataView(ihdr.buffer).setUint32(4, 4, false);
  ihdr[8] = 8;
  ihdr[9] = 2;

  const textKw = enc.encode("Fluctara resonance-card");
  const textBody = enc.encode(envelopeJson);
  const textData = new Uint8Array(textKw.length + 1 + textBody.length);
  textData.set(textKw, 0);
  textData[textKw.length] = 0;
  textData.set(textBody, textKw.length + 1);

  const itxtKw = enc.encode("Fluctara resonance-card-utf8");
  const itxtBody = enc.encode(itxtJson);
  const itxtData = new Uint8Array(itxtKw.length + 5 + itxtBody.length);
  itxtData.set(itxtKw, 0);
  itxtData.set(itxtBody, itxtKw.length + 5);

  return buildPng([
    pngChunk("IHDR", ihdr),
    pngChunk("tEXt", textData),
    pngChunk("iTXt", itxtData),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("scanPrivateFields", () => {
  it("accepts traditional/esoteric programme titles and rejects emails, IPs, phones, biometrics, and private keys", () => {
    expect(
      scanPrivateFields({
        programme_title: "Solfeggio 528 Hz Chakra & Schumann 7.83 Hz Study",
        summary: "Evening acoustic geometry",
        nested: ["pure-tone", 42],
      }),
    ).toEqual([]);

    expect(scanPrivateFields("alice@example.com").length).toBeGreaterThan(0);
    expect(scanPrivateFields("192.168.1.42").length).toBeGreaterThan(0);
    expect(scanPrivateFields("+1 555-234-5678").length).toBeGreaterThan(0);
    expect(scanPrivateFields("RMSSD 64 bpm").length).toBeGreaterThan(0);
    expect(scanPrivateFields({ email: "safe", nested: [{ hrv: 45 }] }).length).toBe(2);
  });
});

describe("parseResonanceCardKeySet", () => {
  it("parses valid versioned key sets and fails closed on malformed inputs", async () => {
    const kp = await generateEd25519Keypair();
    const parsed = parseResonanceCardKeySet({
      schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
      keys: [{ key_id: "k1", public_key_base64url: kp.publicKeyB64 }],
      revoked_key_ids: ["old-k0"],
    });
    expect(parsed).toEqual({
      schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
      keys: [{ key_id: "k1", public_key_base64url: kp.publicKeyB64 }],
      revoked_key_ids: ["old-k0"],
    });

    // Defaults missing revoked_key_ids to empty list.
    expect(
      parseResonanceCardKeySet({
        schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
        keys: [{ key_id: "k1", public_key_base64url: kp.publicKeyB64 }],
      })?.revoked_key_ids,
    ).toEqual([]);

    // Rejects wrong schema, bad key entry, bad revoked list.
    expect(parseResonanceCardKeySet(null)).toBeNull();
    expect(parseResonanceCardKeySet({ schema_version: "bad", keys: [] })).toBeNull();
    expect(
      parseResonanceCardKeySet({
        schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
        keys: [{ key_id: "bad key!", public_key_base64url: kp.publicKeyB64 }],
      }),
    ).toBeNull();
    expect(
      parseResonanceCardKeySet({
        schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
        keys: [{ key_id: "k1", public_key_base64url: kp.publicKeyB64 }],
        revoked_key_ids: "not-an-array",
      }),
    ).toBeNull();
    expect(
      parseResonanceCardKeySet({
        schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
        keys: [{ key_id: "k1", public_key_base64url: kp.publicKeyB64 }],
        revoked_key_ids: ["bad key!"],
      }),
    ).toBeNull();
  });
});

describe("verifyResonanceCardToken", () => {
  it("verifies valid Ed25519 tokens and URL fragments, and refuses revoked kids, unknown kids, 1-byte tampers, and PII payloads", async () => {
    const kp1 = await generateEd25519Keypair();
    const kp2 = await generateEd25519Keypair();
    const payload = samplePayload({ kid: "k1" });
    const token = await signCardPayload(payload as unknown as Record<string, unknown>, kp1.privateKey);
    const url = `https://app.fluctara.com/verify/card#c=${token}`;

    expect(extractTokenFromInput(`  ${url}  `)).toBe(token);
    expect(extractTokenFromInput(token)).toBe(token);

    const keySet: ResonanceCardKeySet = {
      schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
      keys: [
        { key_id: "k1", public_key_base64url: kp1.publicKeyB64 },
        { key_id: "k2", public_key_base64url: kp2.publicKeyB64 },
      ],
      revoked_key_ids: [],
    };

    const ok = await verifyResonanceCardToken(url, keySet);
    expect(ok).toEqual({
      valid: true,
      reason: null,
      payload,
      keyId: "k1",
      path: "token",
    });

    // Revoked kid MUST fail closed even while public key remains published.
    const revokedSet: ResonanceCardKeySet = { ...keySet, revoked_key_ids: ["k1"] };
    expect(await verifyResonanceCardToken(token, revokedSet)).toEqual({
      valid: false,
      reason: "key_revoked",
      payload: null,
      keyId: "k1",
      path: "token",
    });

    // Unknown kid fails closed.
    const unknownSet: ResonanceCardKeySet = { ...keySet, keys: [keySet.keys[1]] };
    expect((await verifyResonanceCardToken(token, unknownSet)).reason).toBe("unknown_key");

    // 1-byte tamper in signature fails closed.
    const parts = token.split(".");
    const tamperedSig = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
    expect((await verifyResonanceCardToken(`${parts[0]}.${parts[1]}.${tamperedSig}`, keySet)).reason).toBe(
      "invalid_signature",
    );

    // 1-byte tamper in payload signed under wrong key fails closed.
    const wrongKeyPayload = samplePayload({ kid: "k2" });
    const wrongSigToken = await signCardPayload(
      wrongKeyPayload as unknown as Record<string, unknown>,
      kp1.privateKey,
    );
    expect((await verifyResonanceCardToken(wrongSigToken, keySet)).reason).toBe("invalid_signature");

    // Private data inside signed payload fails closed.
    const piiToken = await signCardPayload(
      samplePayload({ p: "alice@example.com" }) as unknown as Record<string, unknown>,
      kp1.privateKey,
    );
    expect((await verifyResonanceCardToken(piiToken, keySet)).reason).toBe("private_data_rejected");

    // Malformed tokens / payloads / base64url / extra keys / bad note / subtle failure.
    expect((await verifyResonanceCardToken("BAD.a.b", keySet)).reason).toBe("malformed_token");
    expect((await verifyResonanceCardToken("FLC1.a!b.c", keySet)).reason).toBe("malformed_payload");
    expect((await verifyResonanceCardToken("FLC1.a.short", keySet)).reason).toBe("malformed_payload");
    expect((await verifyResonanceCardToken(`FLC1.${parts[1]}.${toBase64Url(new Uint8Array(32))}`, keySet)).reason).toBe("malformed_payload");
    const extraKeyToken = await signCardPayload(
      { ...(payload as unknown as Record<string, unknown>), extra: 1 },
      kp1.privateKey,
    );
    expect((await verifyResonanceCardToken(extraKeyToken, keySet)).reason).toBe("malformed_payload");
    const badNoteToken = await signCardPayload(
      { ...(payload as unknown as Record<string, unknown>), note: "x".repeat(81) },
      kp1.privateKey,
    );
    expect((await verifyResonanceCardToken(badNoteToken, keySet)).reason).toBe("malformed_payload");
    const badSchemaToken = await signCardPayload(
      { ...(payload as unknown as Record<string, unknown>), d: 0 },
      kp1.privateKey,
    );
    expect((await verifyResonanceCardToken(badSchemaToken, keySet)).reason).toBe("malformed_payload");
    const nonObjBytes = new TextEncoder().encode("[1,2,3]");
    expect(
      (await verifyResonanceCardToken(`FLC1.${toBase64Url(nonObjBytes)}.${toBase64Url(new Uint8Array(64))}`, keySet))
        .reason,
    ).toBe("malformed_payload");

    // Corrupt key bytes trigger catch branch -> invalid_signature.
    const importSpy = vi.spyOn(crypto.subtle, "importKey").mockRejectedValueOnce(new Error("boom"));
    expect((await verifyResonanceCardToken(token, keySet)).reason).toBe("invalid_signature");
    importSpy.mockRestore();
  });
});

describe("verifyResonanceCardPng", () => {
  it("verifies dual tEXt + iTXt PNG chunks and fails closed on CRC, truncation, mismatch, schema, UTF-8, or PII faults", async () => {
    const kp = await generateEd25519Keypair();
    const payload = samplePayload({ kid: "k1" });
    const token = await signCardPayload(payload as unknown as Record<string, unknown>, kp.privateKey);
    const keySet: ResonanceCardKeySet = {
      schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
      keys: [{ key_id: "k1", public_key_base64url: kp.publicKeyB64 }],
      revoked_key_ids: [],
    };

    const envelope = JSON.stringify({
      schema_version: RESONANCE_CARD_SCHEMA_V1,
      verification_token: token,
      payload,
    });
    const png = buildCardPng(envelope);
    const ok = await verifyResonanceCardPng(png, keySet);
    expect(ok).toEqual({
      valid: true,
      reason: null,
      payload,
      keyId: "k1",
      path: "png_chunk",
    });

    // Corrupt signature / truncated header / truncated chunk / bad CRC / missing IEND.
    expect((await verifyResonanceCardPng(new Uint8Array([1, 2, 3]), keySet)).reason).toBe("corrupt_png");
    expect((await verifyResonanceCardPng(png.subarray(0, 12), keySet)).reason).toBe("corrupt_png");
    const badLenPng = new Uint8Array(png);
    new DataView(badLenPng.buffer).setUint32(8, 999999, false);
    expect((await verifyResonanceCardPng(badLenPng, keySet)).reason).toBe("corrupt_png");

    const badCrcPng = new Uint8Array(png);
    badCrcPng[20] ^= 0xff;
    expect((await verifyResonanceCardPng(badCrcPng, keySet)).reason).toBe("corrupt_png");

    const noIend = buildPng([pngChunk("IHDR", new Uint8Array(13))]);
    expect((await verifyResonanceCardPng(noIend, keySet)).reason).toBe("corrupt_png");

    // Bare PNG without Resonance Card metadata chunks.
    const bare = buildPng([pngChunk("IHDR", new Uint8Array(13)), pngChunk("IEND", new Uint8Array(0))]);
    expect((await verifyResonanceCardPng(bare, keySet)).reason).toBe("missing_card_metadata");

    // Mismatched tEXt vs iTXt chunks fail closed.
    const mismatched = buildCardPng(envelope, JSON.stringify({ schema_version: RESONANCE_CARD_SCHEMA_V1, verification_token: "FLC1.x.y" }));
    expect((await verifyResonanceCardPng(mismatched, keySet)).reason).toBe("mismatched_metadata_chunks");

    // Malformed JSON / unsupported schema / PII inside envelope.
    expect((await verifyResonanceCardPng(buildCardPng("not-json"), keySet)).reason).toBe("malformed_metadata_chunk");
    expect(
      (await verifyResonanceCardPng(buildCardPng(JSON.stringify({ schema_version: "bad", verification_token: token })), keySet))
        .reason,
    ).toBe("unsupported_schema");
    expect(
      (
        await verifyResonanceCardPng(
          buildCardPng(JSON.stringify({ schema_version: RESONANCE_CARD_SCHEMA_V1, verification_token: token, email: "a@b.co" })),
          keySet,
        )
      ).reason,
    ).toBe("private_data_rejected");

    // Invalid UTF-8 in tEXt chunk or compressed iTXt chunk fails closed.
    const enc = new TextEncoder();
    const badTextKw = enc.encode("Fluctara resonance-card");
    const badTextData = new Uint8Array(badTextKw.length + 3);
    badTextData.set(badTextKw, 0);
    badTextData[badTextKw.length] = 0;
    badTextData[badTextKw.length + 1] = 0xff;
    badTextData[badTextKw.length + 2] = 0xfe;
    const badUtf8Png = buildPng([
      pngChunk("IHDR", new Uint8Array(13)),
      pngChunk("tEXt", badTextData),
      pngChunk("IEND", new Uint8Array(0)),
    ]);
    expect((await verifyResonanceCardPng(badUtf8Png, keySet)).reason).toBe("malformed_metadata_chunk");

    const badItxtKw = enc.encode("Fluctara resonance-card-utf8");
    const compItxtData = new Uint8Array(badItxtKw.length + 6);
    compItxtData.set(badItxtKw, 0);
    compItxtData[badItxtKw.length + 1] = 1; // compression flag = 1 (unsupported)
    const compItxtPng = buildPng([
      pngChunk("IHDR", new Uint8Array(13)),
      pngChunk("iTXt", compItxtData),
      pngChunk("IEND", new Uint8Array(0)),
    ]);
    expect((await verifyResonanceCardPng(compItxtPng, keySet)).reason).toBe("malformed_metadata_chunk");

    // iTXt-only PNG verifies cleanly too.
    const itxtBody = enc.encode(envelope);
    const itxtOnlyData = new Uint8Array(badItxtKw.length + 5 + itxtBody.length);
    itxtOnlyData.set(badItxtKw, 0);
    itxtOnlyData.set(itxtBody, badItxtKw.length + 5);
    const itxtOnlyPng = buildPng([
      pngChunk("IHDR", new Uint8Array(13)),
      pngChunk("iTXt", itxtOnlyData),
      pngChunk("IEND", new Uint8Array(0)),
    ]);
    expect((await verifyResonanceCardPng(itxtOnlyPng, keySet)).valid).toBe(true);

    // Invalid UTF-8 inside iTXt fails closed cleanly.
    const badItxtUtf8 = new Uint8Array(badItxtKw.length + 7);
    badItxtUtf8.set(badItxtKw, 0);
    badItxtUtf8[badItxtKw.length + 5] = 0xff;
    badItxtUtf8[badItxtKw.length + 6] = 0xfe;
    const badItxtUtf8Png = buildPng([
      pngChunk("IHDR", new Uint8Array(13)),
      pngChunk("iTXt", badItxtUtf8),
      pngChunk("IEND", new Uint8Array(0)),
    ]);
    expect((await verifyResonanceCardPng(badItxtUtf8Png, keySet)).reason).toBe("malformed_metadata_chunk");
  });
});

describe("verifyResonanceCardPng metadata selection", () => {
  it.each([
    ["tEXt", "Description", "missing_card_metadata"],
    ["tEXt", "Description\0Ordinary PNG description", "missing_card_metadata"],
    ["iTXt", "Description", "missing_card_metadata"],
    ["iTXt", "Description\0\0\0\0\0Ordinary PNG description", "missing_card_metadata"],
    ["iTXt", "Fluctara resonance-card-utf8\0\0", "missing_card_metadata"],
    ["iTXt", "Fluctara resonance-card-utf8\0\0\0en", "malformed_metadata_chunk"],
  ])("classifies %s metadata independently of image data (%s)", async (type, text, reason) => {
    const png = buildPng([
      pngChunk("IHDR", new Uint8Array(13)),
      pngChunk(type, new TextEncoder().encode(text)),
      pngChunk("IEND", new Uint8Array(0)),
    ]);
    const keySet: ResonanceCardKeySet = {
      schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
      keys: [],
      revoked_key_ids: [],
    };
    expect(await verifyResonanceCardPng(png, keySet)).toMatchObject({ valid: false, reason });
  });
});

describe("fetchResonanceCardKeys & mintResonanceCard", () => {
  it("fetches public keys anonymously (credentials omit) and rejects non-OK or malformed payloads", async () => {
    const kp = await generateEd25519Keypair();
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
          keys: [{ key_id: "k1", public_key_base64url: kp.publicKeyB64 }],
          revoked_key_ids: [],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const ks = await fetchResonanceCardKeys();
    expect(ks.keys[0].key_id).toBe("k1");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/cymatics/cards/keys"),
      expect.objectContaining({ method: "GET", credentials: "omit" }),
    );

    fetchMock.mockResolvedValueOnce(new Response("unavailable", { status: 503 }));
    await expect(fetchResonanceCardKeys()).rejects.toThrow("The verification keys could not be loaded. The server cannot answer at the moment.");

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ schema_version: "bad" }), { status: 200 }));
    await expect(fetchResonanceCardKeys()).rejects.toThrow("malformed");
  });

  it("blocks private data before sending and surfaces server errors when minting a card", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      mintResonanceCard({
        schema_version: RESONANCE_CARD_SCHEMA_V1,
        programme_title: "alice@example.com",
        evidence_tier: "artistic",
        duration_seconds: 600,
        study: defaultStudy("chladni"),
        colour_scheme: "scpn",
      }),
    ).rejects.toThrow(/Private or biometric/);
    expect(fetchMock).not.toHaveBeenCalled();

    const okResp = {
      schema_version: RESONANCE_CARD_SCHEMA_V1,
      card_id: "0123456789abcdef",
      key_id: "k1",
      verification_token: "FLC1.a.b",
      verification_url: "https://app.fluctara.com/verify/card#c=FLC1.a.b",
      payload: samplePayload(),
      implementation: "python",
      image_format: "png" as const,
      width: 768,
      height: 960,
      image_base64: "iVBORw0KGgo=",
    };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(okResp), { status: 200 }));
    const minted = await mintResonanceCard({
      schema_version: RESONANCE_CARD_SCHEMA_V1,
      programme_title: "Evening Study",
      evidence_tier: "artistic",
      duration_seconds: 600,
      study: defaultStudy("chladni"),
      colour_scheme: "scpn",
    });
    expect(minted.card_id).toBe("0123456789abcdef");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/cymatics/cards"),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Signing disabled" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(
      mintResonanceCard({
        schema_version: RESONANCE_CARD_SCHEMA_V1,
        programme_title: "Evening Study",
        evidence_tier: "artistic",
        duration_seconds: 600,
        study: defaultStudy("chladni"),
        colour_scheme: "scpn",
      }),
    ).rejects.toThrow("Signing disabled");
  });
});
