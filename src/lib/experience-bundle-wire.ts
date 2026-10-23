// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Strict portable experience wire primitives
/** Require precisely the declared own fields, without coercion or silent dropping. */
export function experienceRecord(value: unknown, fields: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== fields.length || fields.some(key => !Object.hasOwn(value, key))) throw new Error("Unsupported experience record fields.");
  return value as Record<string, unknown>;
}
/** Match exact portable identity syntax instead of accepting URLs or arbitrary text. */
export function experienceIdentifier(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:/+-]{0,127}$/.test(value)) throw new Error("Invalid experience reference identity.");
  return value;
}
/** Require a lowercase SHA-256 of exact original bytes. */
export function experienceDigest(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) throw new Error("Invalid experience digest.");
  return value;
}
/** Require finite browser-exact integer bounds. */
export function experienceCount(value: unknown, minimum: number, maximum: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error("Invalid experience byte or frame count.");
  return value;
}
/** Require bounded valid Unicode text without controls or scalar rounding. */
export function experienceText(value: unknown, maximum: number): string {
  if (typeof value !== "string" || !value || Array.from(value).length > maximum || /[\u0000-\u001f\uD800-\uDFFF]/u.test(value)) throw new Error("Invalid experience text.");
  return value;
}
/** Preserve explicit offset/microsecond spelling and reject normalized invalid calendar dates. */
export function experienceTime(value: unknown): string {
  if (typeof value !== "string") throw new Error("Experience time requires a date and UTC offset.");
  const match = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(?:[Zz]|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if (!match) throw new Error("Experience time requires a date and UTC offset.");
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1] || Number(match[4]) > 23 || Number(match[5]) > 59 || Number(match[6]) > 59 || (match[8] && (Number(match[9]) > 23 || Number(match[10]) > 59)) || !Number.isFinite(Date.parse(value))) throw new Error("Experience calendar time is invalid.");
  return value;
}
/** Normalize only validated absolute time, retaining all six microsecond digits exactly. */
export function experienceUtcTime(value: unknown): string {
  const text = experienceTime(value), date = new Date(text), iso = date.toISOString();
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) throw new Error("Experience UTC time is outside its supported calendar.");
  const fraction = /\.(\d{1,6})/.exec(text), micros = (fraction ? fraction[1] : "").padEnd(6, "0");
  return iso.slice(0, -5) + (micros === "000000" ? "" : "." + micros) + "Z";
}
/** Decode canonical Base64 of an exact Ed25519 key or signature byte count. */
export function experienceBase64(value: unknown, size: number): Uint8Array<ArrayBuffer> {
  if (typeof value !== "string" || value.length !== 4 * Math.ceil(size / 3)) throw new Error("Invalid experience cryptographic bytes.");
  let decoded: string;
  try { decoded = atob(value); } catch { throw new Error("Invalid experience cryptographic bytes."); }
  if (decoded.length !== size || btoa(decoded) !== value) throw new Error("Invalid experience cryptographic bytes.");
  return Uint8Array.from(decoded, character => character.charCodeAt(0));
}
/** Hash immutable exact bytes through the platform cryptography implementation. */
export async function experienceSha256(data: ArrayBuffer): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Encode a finite IEEE float with Python JSON's decimal/exponent and signed-zero spelling. */
export function experienceFloat(value: number): string {
  if (!Number.isFinite(value)) throw new Error("Experience JSON requires a finite float.");
  if (Object.is(value, -0)) return "-0.0";
  const magnitude = Math.abs(value);
  if (magnitude !== 0 && (magnitude < 1e-4 || magnitude >= 1e16)) {
    const [mantissa, exponent] = value.toExponential().split("e"), power = Number(exponent);
    return `${mantissa}e${power < 0 ? "-" : "+"}${Math.abs(power).toString().padStart(2, "0")}`;
  }
  return Number.isInteger(value) ? `${value}.0` : String(value);
}
