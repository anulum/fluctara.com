// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Consumer output observation without a page
// @vitest-environment node
import { describe, expect, it } from "vitest";
import { observeConsumerOutput } from "./outputCapability";

describe("observeConsumerOutput without a page", () => {
  it("claims no route, engine or browser", async () => {
    expect(typeof window).toBe("undefined");
    expect(await observeConsumerOutput()).toMatchObject({
      route_state: "unknown", permission: "unavailable", sample_rate_hz: null, max_channel_count: null,
      output_latency_s: null, browser_family: "other",
    });
  });

  it("names no platform where the runtime has no navigator", async () => {
    const bare = await observeConsumerOutput({ page: {} });
    expect(bare).toMatchObject({ permission: "unavailable", platform_family: null, browser_family: null });
  });
});
