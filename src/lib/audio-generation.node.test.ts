// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio generation outside a browser document
// @vitest-environment node
//
// Next.js evaluates client modules during server rendering, where no window or tab
// storage exists. These tests pin that the identity store and generation client stay
// usable there: nothing is persisted, nothing is announced, and nothing throws.
import { afterEach, expect, it, vi } from "vitest";
import { AudioGeneration } from "./audio-generation";
import { clearAudioIntents } from "./audio-intents";

afterEach(() => { vi.unstubAllGlobals(); });

it("reports no cleared retry identities when no browser storage exists", () => {
  expect(typeof window).toBe("undefined");
  expect(clearAudioIntents()).toEqual([]);
});

it("sends an identified request without tab storage or a change announcement", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response("RIFF", { headers: { "Content-Type": "audio/wav" } }));
  vi.stubGlobal("fetch", fetch);
  const blob = await new AudioGeneration("owner").generate("binaural", { duration_s: 0.1 });
  expect(await blob.text()).toBe("RIFF");
  const headers = new Headers((fetch.mock.calls[0][1] as RequestInit).headers);
  expect(headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
  expect(headers.get("X-Fluctara-Account-ID")).toBe("owner");
});
