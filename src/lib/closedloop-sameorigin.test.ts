// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — closedLoopUrl same-origin fallback (empty API base)
import { describe, expect, it, vi } from "vitest";

// With no configured API base (same-origin deploy) the URL is derived from the
// page origin instead.
vi.mock("./config", () => ({ API_BASE: "" }));

import { closedLoopUrl } from "./closedloop";

describe("closedLoopUrl with no API base", () => {
  it("falls back to the window origin as a ws URL", () => {
    const url = closedLoopUrl("tok");
    const expected = window.location.origin.replace(/^http/, "ws");
    expect(url).toBe(`${expected}/ws/closedloop?token=tok`);
    expect(url.startsWith("ws")).toBe(true);
  });
});
