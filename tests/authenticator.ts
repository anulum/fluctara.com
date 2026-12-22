// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Codes of an authenticator app for tests that sign in on a real server
import { createHmac } from "node:crypto";

/** The code an authenticator app shows for a base32 key at one 30-second step (RFC 6238, SHA-1, six digits). */
export function authenticatorCode(key: string, step: number): string {
  const bits = [...key].map((letter) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter).toString(2).padStart(5, "0")).join("");
  const secret = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", secret).update(counter).digest();
  const offset = digest[19] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** The present 30-second step, once it lasts long enough for the requests that use it. */
export async function freshStep(): Promise<number> {
  while (Date.now() % 30_000 > 20_000) await new Promise((done) => setTimeout(done, 500));
  return Math.floor(Date.now() / 30_000);
}
