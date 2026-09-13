// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Saved project source inspection
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fixture from "../../../tests/fixtures/workspace-reference.json";
import { parseWorkspaceReference } from "@/lib/workspace-reference";
import { StudioSourceReferences } from "./StudioSourceReferences";

const transport = vi.fn<typeof fetch>();
const reference = parseWorkspaceReference(fixture.reference);
beforeEach(() => { transport.mockReset(); vi.stubGlobal("fetch", transport); });
afterEach(() => vi.unstubAllGlobals());

it("inspects exact saved identity through the real shared client without enabling output", async () => {
  transport.mockResolvedValue(new Response(JSON.stringify(fixture)));
  render(<StudioSourceReferences references={[reference]} />);
  await screen.findByText("Available", { exact: true });
  expect(JSON.parse(String(transport.mock.calls[0][1]?.body))).toEqual(reference);
  expect(transport.mock.calls[0][1]?.credentials).toBe("include");
  expect(screen.getByText(/Availability does not authorize/)).toBeVisible();
  expect(screen.getByText("SHA-256: " + reference.sha256)).toBeVisible();
});

it.each([404, 409, 410, 503])("preserves the pinned source after refusal %s and supports an explicit recheck", async status => {
  transport.mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Pinned source refused" }), { status }));
  transport.mockResolvedValueOnce(new Response(JSON.stringify(fixture)));
  render(<StudioSourceReferences references={[reference]} />);
  await screen.findByText("Unavailable or unverified");
  expect(screen.getByText("Pinned source refused")).toBeVisible();
  expect(screen.getByText("SHA-256: " + reference.sha256)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Check sources again" }));
  await screen.findByText("Available", { exact: true });
  expect(JSON.parse(String(transport.mock.calls[1][1]?.body))).toEqual(reference);
});

it("refuses a substituted digest even when the server returns HTTP success", async () => {
  transport.mockResolvedValue(new Response(JSON.stringify({ ...fixture, reference: { ...reference, sha256: "0".repeat(64) } })));
  render(<StudioSourceReferences references={[reference]} />);
  await screen.findByText("Unavailable or unverified");
  expect(screen.getByText("SHA-256: " + reference.sha256)).toBeVisible();
  expect(screen.queryByText("Available", { exact: true })).not.toBeInTheDocument();
});

it("aborts the previous project inspection and ignores its late response", async () => {
  let finish!: (response: Response) => void;
  transport.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  transport.mockResolvedValueOnce(new Response(JSON.stringify({ ...fixture, reference: { ...reference, id: "other-source" } })));
  const mounted = render(<StudioSourceReferences references={[reference]} />);
  await waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
  const signal = transport.mock.calls[0][1]?.signal;
  mounted.rerender(<StudioSourceReferences references={[{ ...reference, id: "other-source" }]} />);
  await screen.findByText("Available", { exact: true });
  expect(signal?.aborted).toBe(true);
  await act(async () => { finish(new Response(JSON.stringify(fixture))); });
  expect(screen.queryByText(/procedural-gentle-rain/)).not.toBeInTheDocument();
  expect(screen.getByText(/other-source/)).toBeVisible();
});

it("names an unverifiable source whose response body fails without an error object", async () => {
  transport.mockResolvedValue(new Response(new ReadableStream({ pull(controller) { controller.error("connection reset"); } })));
  render(<StudioSourceReferences references={[reference]} />);
  await screen.findByText("Unavailable or unverified", { exact: true });
  expect(screen.getByText("Source could not be verified.")).toBeVisible();
});

it("ignores a rejection that arrives after the inspection was replaced", async () => {
  transport.mockImplementationOnce((_input, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
  }));
  transport.mockResolvedValueOnce(new Response(JSON.stringify(fixture)));
  render(<StudioSourceReferences references={[reference]} />);
  await waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "Check sources again" }));
  await screen.findByText("Available", { exact: true });
  expect(transport.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(screen.queryByText("Unavailable or unverified")).not.toBeInTheDocument();
});
