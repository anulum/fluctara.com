// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated workspace reference client tests
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fixture from "../../tests/fixtures/workspace-reference.json";
import { discoverWorkspaceReference, resolveWorkspaceReference } from "./workspace-reference-client";
import { parseWorkspaceReference } from "./workspace-reference";

const transport = vi.fn<typeof fetch>();
beforeEach(() => { transport.mockReset(); vi.stubGlobal("fetch", transport); });
afterEach(() => vi.unstubAllGlobals());

it("uses existing authenticated transport and submits the exact pinned reference", async () => {
  transport.mockResolvedValue(new Response(JSON.stringify(fixture)));
  const reference = parseWorkspaceReference(fixture.reference);
  const discovered = await discoverWorkspaceReference(reference.authority, reference.id, reference.version);
  expect(discovered).toEqual(fixture);
  expect(transport.mock.calls[0][1]?.credentials).toBe("include");
  transport.mockResolvedValue(new Response(JSON.stringify(fixture)));
  expect(await resolveWorkspaceReference(reference)).toEqual(fixture);
  expect(JSON.parse(transport.mock.calls[1][1]?.body as string)).toEqual(reference);
});

it.each([404, 409, 410, 503])("preserves refusal from actual HTTP status %s", async (status) => {
  transport.mockResolvedValue(new Response(JSON.stringify({ detail: "Reference refused" }), { status }));
  await expect(resolveWorkspaceReference(parseWorkspaceReference(fixture.reference))).rejects.toThrow("Reference refused");
});

it("refuses substituted identities, changed digests and inactive success responses", async () => {
  const reference = parseWorkspaceReference(fixture.reference);
  transport.mockResolvedValueOnce(new Response(JSON.stringify({ ...fixture, reference: { ...reference, id: "different" } })));
  await expect(discoverWorkspaceReference(reference.authority, reference.id, reference.version)).rejects.toThrow("different");
  for (const change of [{ reference: { ...reference, sha256: "0".repeat(64) } }, { lifecycle: "withdrawn" }]) {
    transport.mockResolvedValueOnce(new Response(JSON.stringify({ ...fixture, ...change })));
    await expect(resolveWorkspaceReference(reference)).rejects.toThrow("pinned");
  }
});
