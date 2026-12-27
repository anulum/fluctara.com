// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Experimental Lab API client tests
import { beforeEach, describe, expect, it, vi } from "vitest";

const transport = vi.hoisted(() => ({
  authenticatedFetch: vi.fn(),
  authenticatedJson: vi.fn(),
}));

vi.mock("./api", () => transport);

import { cosmicLabApi, type LabExplorationContent } from "./cosmic-lab-api";

const CONTENT = { title: "Lab" } as LabExplorationContent;

beforeEach(() => {
  transport.authenticatedFetch.mockReset();
  transport.authenticatedJson.mockReset().mockResolvedValue({});
});

describe("cosmicLabApi", () => {
  it("uses owner-only JSON routes and preserves optimistic fields", async () => {
    await cosmicLabApi.list(7);
    expect(transport.authenticatedJson).toHaveBeenLastCalledWith(
      "/api/v1/cosmic/lab/explorations?limit=7",
    );
    await cosmicLabApi.create("create.1", CONTENT);
    expect(transport.authenticatedJson).toHaveBeenLastCalledWith(
      "/api/v1/cosmic/lab/explorations",
      expect.objectContaining({ method: "POST" }),
    );
    expect(
      JSON.parse(transport.authenticatedJson.mock.calls.at(-1)?.[1].body as string),
    ).toEqual({ idempotency_key: "create.1", content: CONTENT });

    await cosmicLabApi.revise("lab/1", 3, "revise.4", CONTENT);
    expect(transport.authenticatedJson.mock.calls.at(-1)?.[0]).toContain(
      "/lab%2F1?expected_revision=3",
    );
    expect(
      JSON.parse(transport.authenticatedJson.mock.calls.at(-1)?.[1].body as string),
    ).toEqual({ idempotency_key: "revise.4", content: CONTENT });

    await cosmicLabApi.delete("lab/1", 4, "delete.4");
    const deletion = transport.authenticatedJson.mock.calls.at(-1);
    expect(deletion?.[0]).toContain("/lab%2F1");
    expect(deletion?.[1].method).toBe("DELETE");
    expect(JSON.parse(deletion?.[1].body as string)).toEqual({
      idempotency_key: "delete.4",
      expected_revision: 4,
    });
  });

  it("downloads audition and bundle blobs", async () => {
    const blob = new Blob(["zip"]);
    transport.authenticatedFetch.mockResolvedValue({
      ok: true,
      status: 200,
      blob: vi.fn().mockResolvedValue(blob),
    });
    await expect(cosmicLabApi.audition("lab/1")).resolves.toBe(blob);
    expect(transport.authenticatedFetch.mock.calls[0][0]).toContain("lab%2F1/audition");
    await expect(cosmicLabApi.bundle("lab/1")).resolves.toBe(blob);
    expect(transport.authenticatedFetch.mock.calls[1][0]).toContain("lab%2F1/bundle");
  });

  it("uses backend detail and bounded fallbacks for failed downloads", async () => {
    transport.authenticatedFetch.mockResolvedValueOnce({
      ok: false,
      status: 422,
      json: vi.fn().mockResolvedValue({ detail: "stale source" }),
    });
    await expect(cosmicLabApi.audition("lab.1")).rejects.toThrow("stale source");

    transport.authenticatedFetch.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: vi.fn().mockResolvedValue({ detail: { code: "offline" } }),
    });
    await expect(cosmicLabApi.bundle("lab.1")).rejects.toThrow(
      "The file could not be downloaded. The server cannot answer at the moment.",
    );

    transport.authenticatedFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: vi.fn().mockRejectedValue(new Error("not JSON")),
    });
    await expect(cosmicLabApi.bundle("lab.1")).rejects.toThrow(
      "The file could not be downloaded. The server cannot answer at the moment.",
    );
  });
});
