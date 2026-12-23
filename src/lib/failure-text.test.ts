// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Text shown for a failed action, tests

import { describe, expect, it } from "vitest";
import { failureText } from "./failure-text";

describe("failureText", () => {
  it("shows the message of an error and of each kind of error", async () => {
    expect(failureText(new Error("Claim not found"), "Unavailable")).toBe("Claim not found");
    const invalid = await new Response("no JSON").json().catch((reason: unknown) => reason);
    expect(failureText(invalid, "Unavailable")).toMatch(/JSON/);
    expect(failureText(AbortSignal.abort().reason, "Unavailable")).toMatch(/aborted/);
  });

  it.each(["offline", undefined, null, 503, { message: "not an error" }])(
    "shows the fallback for a rejection with %j", (reason) => {
      expect(failureText(reason, "Unavailable")).toBe("Unavailable");
    },
  );
});
