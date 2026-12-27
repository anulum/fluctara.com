// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Text shown for a failed action, tests

import { describe, expect, it } from "vitest";
import { failureText, reasonIn, refusalText, statedReason, UNEXPLAINED_REFUSAL } from "./failure-text";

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

  it.each(["", " ", '{"code":"not_ready"}', '[{"loc":["query","wait"],"msg":"too long"}]'])(
    "shows the fallback for an error whose message is no sentence: %j", (message) => {
      expect(failureText(new Error(message), "Unavailable")).toBe("Unavailable");
    },
  );
});

describe("a refusal", () => {
  it.each([
    [401, "Your sign-in has ended. Sign in again."],
    [403, "This account is not allowed to do this."],
    [404, "This is no longer available. Reload the page."],
    [410, "This is no longer available. Reload the page."],
    [408, "The server is busy. Wait a minute and try again."],
    [429, "The server is busy. Wait a minute and try again."],
    [500, "The server cannot answer at the moment. Try again in a few minutes."],
    [503, "The server cannot answer at the moment. Try again in a few minutes."],
    [409, UNEXPLAINED_REFUSAL],
    [422, UNEXPLAINED_REFUSAL],
  ])("says what status %d means and what helps, without the number", (status, sentence) => {
    expect(refusalText(status)).toBe(sentence);
    expect(sentence).not.toMatch(/\d/);
  });

  it("gives the sentence of the server, alone or beside a code", () => {
    expect(reasonIn({ detail: "Claim not found" })).toBe("Claim not found");
    expect(reasonIn({ detail: { code: "membership_required", message: "This needs the Pro plan." } })).toBe("This needs the Pro plan.");
  });

  it.each([null, "text", {}, { detail: null }, { detail: "" }, { detail: 7 }, { detail: { code: "x" } }, { detail: [{ msg: "too long" }] }])(
    "has no sentence in %j", (body) => {
      expect(reasonIn(body)).toBeUndefined();
    },
  );

  it("reads the sentence from an answer, and none from a gateway that answers without JSON", async () => {
    expect(await statedReason(Response.json({ detail: "Claim not found" }, { status: 404 }))).toBe("Claim not found");
    expect(await statedReason(new Response("<html>bad gateway</html>", { status: 502 }))).toBeUndefined();
  });
});
