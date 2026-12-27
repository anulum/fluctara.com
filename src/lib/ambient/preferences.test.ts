// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for ambient catalogue, preferences, privacy clearing, and admission header

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PINNED_AMBIENT_CATALOGUE,
  activeAmbientSources,
  fetchAmbientCatalogue,
} from "./catalogue";
import {
  AMBIENT_PREFERENCE_SCHEMA,
  ambientPreferenceKey,
  clearAllAmbientPreferences,
  readAmbientPreference,
  removeAmbientPreference,
  writeAmbientPreference,
} from "./preferences";
import { clearFunctionalBrowserData } from "../privacy-controls";
import { LISTENING_ADMISSION_HEADER, fetchAmbientChunk } from "./api";

// These tests drive the bed with procedural fixture sources; which sources a listener may
// hear is tested on its own, without this override, in the listening-approval tests.
vi.mock("./listening-approval", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./listening-approval")>()),
  isApprovedForListening: () => true,
}));

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ambient preferences and catalogue governance", () => {
  it("scopes opt-in preferences by account, preserves requested gain, and rejects stale/invalid entries", () => {
    const active = activeAmbientSources();
    expect(active).toHaveLength(14);
    expect(() => ambientPreferenceKey("  ")).toThrow("Account identifier");

    // Default unremembered read
    expect(readAmbientPreference(undefined, active).remembered).toBe(false);
    expect(readAmbientPreference("acct-a", active).remembered).toBe(false);

    // Account A saves Rain 1.0.0 at -22 dB; Account B remains isolated.
    const rain = active[0];
    writeAmbientPreference("acct-a", rain, -22);
    expect(readAmbientPreference("acct-b", active).remembered).toBe(false);
    const readA = readAmbientPreference("acct-a", active);
    expect(readA).toEqual({
      remembered: true,
      source: rain,
      requestedGainDb: -22,
      rejectedReason: null,
    });

    // Saving explicit Off keeps remembered=true and source=null.
    writeAmbientPreference("acct-a", null, -18);
    expect(readAmbientPreference("acct-a", active)).toEqual({
      remembered: true,
      source: null,
      requestedGainDb: -18,
      rejectedReason: null,
    });

    // Out-of-range gain refuses to write.
    expect(() => writeAmbientPreference("acct-a", rain, 3)).toThrow("[-60, 0]");

    // Withdrawn version 0.9.0 is dropped with rejectedReason = "stale".
    localStorage.setItem(
      ambientPreferenceKey("acct-a"),
      JSON.stringify({
        schemaVersion: AMBIENT_PREFERENCE_SCHEMA,
        sourceId: "procedural-gentle-rain",
        sourceVersion: "0.9.0",
        requestedGainDb: -24,
      }),
    );
    const stale = readAmbientPreference("acct-a", active);
    expect(stale.rejectedReason).toBe("stale");
    expect(localStorage.getItem(ambientPreferenceKey("acct-a"))).toBeNull();

    // Unknown schema, malformed JSON, extra keys, and half-null source drop with "invalid".
    for (const bad of [
      "{not-json",
      "[]",
      JSON.stringify({
        schemaVersion: "wrong",
        sourceId: null,
        sourceVersion: null,
        requestedGainDb: -24,
      }),
      JSON.stringify({
        schemaVersion: AMBIENT_PREFERENCE_SCHEMA,
        sourceId: "procedural-gentle-rain",
        sourceVersion: null,
        requestedGainDb: -24,
      }),
    ]) {
      localStorage.setItem(ambientPreferenceKey("acct-a"), bad);
      expect(readAmbientPreference("acct-a", active).rejectedReason).toBe("invalid");
    }

    writeAmbientPreference("acct-a", rain, -24);
    removeAmbientPreference("acct-a");
    expect(localStorage.getItem(ambientPreferenceKey("acct-a"))).toBeNull();
  });

  it("clears all account-scoped ambient preferences during clearFunctionalBrowserData", async () => {
    const rain = activeAmbientSources()[0];
    writeAmbientPreference("acct-1", rain, -24);
    writeAmbientPreference("acct-2", rain, -30);
    const cleared = await clearFunctionalBrowserData();
    expect(cleared.storageKeys).toContain(ambientPreferenceKey("acct-1"));
    expect(cleared.storageKeys).toContain(ambientPreferenceKey("acct-2"));
    expect(clearAllAmbientPreferences()).toEqual([]);
  });

  it("refreshes catalogue lifecycles from the server and marks missing entries withdrawn", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          sources: [
            {
              source_id: "procedural-gentle-rain",
              version: "1.0.0",
              lifecycle: "active",
            },
            {
              source_id: "procedural-gentle-forest",
              version: "1.0.0",
              lifecycle: "withdrawn",
            },
          ],
        }),
      ),
    );
    const refreshed = await fetchAmbientCatalogue();
    expect(refreshed).toHaveLength(PINNED_AMBIENT_CATALOGUE.length);
    expect(refreshed.find((e) => e.key === "procedural-gentle-rain@1.0.0")?.lifecycle).toBe(
      "active",
    );
    expect(refreshed.find((e) => e.key === "procedural-gentle-forest@1.0.0")?.lifecycle).toBe(
      "withdrawn",
    );

    vi.stubGlobal("fetch", vi.fn(async () => new Response("err", { status: 503 })));
    await expect(fetchAmbientCatalogue()).rejects.toThrow("The ambient sounds could not be loaded. The server cannot answer at the moment.");

    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ sources: "bad" })));
    await expect(fetchAmbientCatalogue()).rejects.toThrow("Invalid ambient catalogue payload");
  });

  it("ignores malformed catalogue rows and reads every server lifecycle", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          sources: [
            null,
            "procedural-gentle-rain@1.0.0",
            { source_id: 7, version: "1.0.0", lifecycle: "active" },
            { source_id: "procedural-gentle-rain", version: 1, lifecycle: "active" },
            { source_id: "procedural-gentle-rain", version: "1.0.0", lifecycle: "paused" },
            { source_id: "procedural-gentle-ocean", version: "1.0.0", lifecycle: "superseded" },
            { source_id: "procedural-gentle-wind", version: "1.0.0", lifecycle: "active" },
          ],
        }),
      ),
    );
    const refreshed = await fetchAmbientCatalogue();
    const lifecycle = (key: string) => refreshed.find((entry) => entry.key === key)?.lifecycle;
    // Rows with a wrong type or an unknown lifecycle say nothing, so the pinned entry counts as withdrawn.
    expect(lifecycle("procedural-gentle-rain@1.0.0")).toBe("withdrawn");
    expect(lifecycle("procedural-gentle-ocean@1.0.0")).toBe("superseded");
    expect(lifecycle("procedural-gentle-wind@1.0.0")).toBe("active");
  });

  it("treats unreadable or absent browser storage as no preference", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(readAmbientPreference("acct-storage", activeAmbientSources())).toMatchObject({
      remembered: false,
      source: null,
    });
    vi.restoreAllMocks();
    localStorage.setItem(ambientPreferenceKey("acct-x"), "kept");
    removeAmbientPreference(undefined);
    expect(localStorage.getItem(ambientPreferenceKey("acct-x"))).toBe("kept");
    vi.stubGlobal("window", undefined);
    writeAmbientPreference("acct-ssr", null, -24);
    removeAmbientPreference("acct-ssr");
    expect(clearAllAmbientPreferences()).toEqual([]);
    vi.unstubAllGlobals();
    expect(localStorage.getItem(ambientPreferenceKey("acct-ssr"))).toBeNull();
    expect(localStorage.getItem(ambientPreferenceKey("acct-x"))).toBe("kept");
  });

  it("sends X-Fluctara-Listening-Admission header when fetchAmbientChunk receives admissionId", async () => {
    let capturedHeaders: HeadersInit | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        capturedHeaders = init?.headers;
        return new Response("denied", { status: 404 });
      }),
    );
    const source = activeAmbientSources()[0];
    await expect(
      fetchAmbientChunk(
        {
          schema_version: "fluctara.ambient-chunk-request.v1",
          source_id: source.source_id,
          source_version: source.source_version,
          sample_rate_hz: 48_000,
          start_frame: 0,
          frame_count: 96_000,
          request_id: "req-1",
          playback_epoch: 1,
          selection_revision: 1,
        },
        source,
        new AbortController().signal,
        "adm-8h-xyz",
      ),
    ).rejects.toThrow("This is no longer available. Reload the page.");
    const headers = new Headers(capturedHeaders);
    expect(headers.get(LISTENING_ADMISSION_HEADER)).toBe("adm-8h-xyz");
  });
});
