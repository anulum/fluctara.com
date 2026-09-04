// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Ambient request boundary tests
import { expect, it } from "vitest";
import { nativePackets } from "../../../tests/ambient/fixtures";
import { isFrame, validateAmbientRequest } from "./contracts";
import type { AmbientRequest } from "./contracts";

it("accepts native requests and rejects unsafe allocations and correlation identities", () => {
  const { request } = nativePackets[0];
  expect(isFrame(0)).toBe(true);
  for (const value of [true, "1", -1, NaN, Infinity, 0.1, Number.MAX_SAFE_INTEGER + 1]) expect(isFrame(value)).toBe(false);
  nativePackets.forEach(({ request }) => validateAmbientRequest(request));
  for (const patch of [{ extra: 0 }, { schema_version: "unknown" }, { source_id: "" }, { source_id: 5 },
    { source_version: "latest" }, { source_version: 3 }, { source_version: "1".repeat(33) },
    { request_id: "" }, { request_id: 4 }, { sample_rate_hz: 96000 }, { frame_count: 0 },
    { frame_count: 88201 }, { start_frame: -1 }, { frame_count: 1.1 },
    { start_frame: Number.MAX_SAFE_INTEGER }, { playback_epoch: -1 }, { selection_revision: 0.2 }]) {
    expect(() => validateAmbientRequest({ ...request, ...patch } as AmbientRequest)).toThrow(/Invalid/);
  }
});
