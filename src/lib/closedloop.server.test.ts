// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — address of the closed loop outside a page
// @vitest-environment node
import { describe, expect, it } from "vitest";
import { closedLoopUrl } from "./closedloop";

describe("closedLoopUrl without a page", () => {
  it("names no host when neither a base nor a page gives one", () => {
    expect(typeof window).toBe("undefined");
    expect(closedLoopUrl()).toBe("/ws/closedloop");
  });
});
