// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser audio identity custody tests
import { webcrypto } from "node:crypto";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  audioIntentEpoch, audioIntentFingerprint, retainAudioIntent,
  releaseAudioIntent, clearAudioIntents,
} from "./audio-intents";

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  window.sessionStorage.clear();
  clearAudioIntents();
});
afterEach(() => vi.unstubAllGlobals());

describe("tab audio request custody", () => {
  it("clears only its own retry metadata and reports the removed key", async () => {
    const fingerprint = await audioIntentFingerprint("owner", "one");
    retainAudioIntent(fingerprint, crypto.randomUUID(), audioIntentEpoch());
    window.sessionStorage.setItem("another-app", "preserve");
    // The functional privacy entry point is qualified with the browser privacy controls.
    expect(clearAudioIntents()).toEqual(["fluctara_audio_intents_v1"]);
    expect(window.sessionStorage.getItem("fluctara_audio_intents_v1")).toBeNull();
    expect(window.sessionStorage.getItem("another-app")).toBe("preserve");
  });

  it("retains only a real digest and UUID and separates accounts", async () => {
    const fingerprint = await audioIntentFingerprint("owner", "private settings");
    const other = await audioIntentFingerprint("other", "private settings");
    expect(other).not.toBe(fingerprint);
    const intent = crypto.randomUUID();
    expect(retainAudioIntent(fingerprint, intent, audioIntentEpoch())).toBe(intent);
    expect(retainAudioIntent(fingerprint, crypto.randomUUID(), audioIntentEpoch())).toBe(intent);
    const stored = window.sessionStorage.getItem("fluctara_audio_intents_v1")!;
    expect(JSON.parse(stored)).toEqual({ [fingerprint]: intent });
    expect(stored).not.toContain("owner");
    expect(stored).not.toContain("private settings");
  });

  it("acknowledges only the exact identity and preserves another request", async () => {
    const first = await audioIntentFingerprint("owner", "one");
    const second = await audioIntentFingerprint("owner", "two");
    const intent = retainAudioIntent(first, crypto.randomUUID(), audioIntentEpoch());
    const other = retainAudioIntent(second, crypto.randomUUID(), audioIntentEpoch());
    releaseAudioIntent(first, crypto.randomUUID());
    expect(retainAudioIntent(first, crypto.randomUUID(), audioIntentEpoch())).toBe(intent);
    releaseAudioIntent(first, intent);
    expect(JSON.parse(window.sessionStorage.getItem("fluctara_audio_intents_v1")!)).toEqual({ [second]: other });
    releaseAudioIntent(second, other);
    expect(window.sessionStorage.getItem("fluctara_audio_intents_v1")).toBeNull();
  });

  it("refuses stale reservation after privacy clearing", async () => {
    const before = audioIntentEpoch();
    const fingerprint = await audioIntentFingerprint("owner", "one");
    retainAudioIntent(fingerprint, crypto.randomUUID(), before);
    expect(clearAudioIntents()).toEqual(["fluctara_audio_intents_v1"]);
    expect(() => retainAudioIntent(fingerprint, crypto.randomUUID(), before)).toThrow("cleared");
    expect(clearAudioIntents()).toEqual([]);
  });

  it.each(["{", "[]", "null", '{"invalid":"invalid"}'])("refuses damaged storage %s", async (raw) => {
    window.sessionStorage.setItem("fluctara_audio_intents_v1", raw);
    const fingerprint = await audioIntentFingerprint("owner", "one");
    expect(() => retainAudioIntent(fingerprint, crypto.randomUUID(), audioIntentEpoch())).toThrow();
    expect(window.sessionStorage.getItem("fluctara_audio_intents_v1")).toBe(raw);
  });

  it("bounds unresolved metadata without evicting the oldest intent", async () => {
    const keys = await Promise.all(Array.from({ length: 33 }, (_, i) => audioIntentFingerprint("owner", String(i))));
    const first = crypto.randomUUID();
    keys.slice(0, 32).forEach((key, i) => retainAudioIntent(key, i === 0 ? first : crypto.randomUUID(), audioIntentEpoch()));
    expect(() => retainAudioIntent(keys[32], crypto.randomUUID(), audioIntentEpoch())).toThrow("Resolve pending");
    expect(retainAudioIntent(keys[0], crypto.randomUUID(), audioIntentEpoch())).toBe(first);
  });
});
