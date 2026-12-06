// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frozen result downloads, decode failure and URL lifecycle
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { cymaticsApi, importImage } from "@/lib/cymatics/client";
import { defaultControls, defaultStudy, type ImageOutput } from "@/lib/cymatics/contracts";
import { cymaticsMessages } from "@/lib/cymatics/messages";
import { Result } from "./Result";

const m = cymaticsMessages("en");
const blobs = new Map<string, Blob>();
let serial = 0;
let initial: ImageOutput;
let replacement: ImageOutput;
beforeAll(async () => {
  await startRuntime();
  initial = await cymaticsApi.render({ ...defaultControls(), width: 16, height: 8 }, new AbortController().signal);
  replacement = await cymaticsApi.render({ ...defaultControls(), study: defaultStudy("faraday"), width: 32, height: 16 }, new AbortController().signal);
}, 120_000);
afterAll(stopRuntime, 120_000);
beforeEach(() => {
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn((blob: Blob) => {
    const url = `blob:result-${++serial}`; blobs.set(url, blob); return url;
  }) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn((url: string) => blobs.delete(url)) });
});
afterEach(() => { cleanup(); blobs.clear(); vi.restoreAllMocks(); });

async function blobBytes(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

async function load(image: HTMLElement, output: ImageOutput, width = output.controls.width, height = output.controls.height) {
  Object.defineProperties(image, { naturalWidth: { configurable: true, value: width }, naturalHeight: { configurable: true, value: height } });
  await act(async () => { fireEvent.load(image); });
}

it("shows no download until the actual rendered dimensions are accepted, then exports the frozen result", async () => {
  const ready = vi.fn();
  const view = render(<Result output={null} m={m} edited={false} ready={ready} />);
  expect(screen.getByText(m.noResult)).toBeVisible();
  view.rerender(<Result output={initial} m={m} edited={false} ready={ready} />);
  const image = await screen.findByRole("img");
  expect(screen.queryByRole("link")).toBeNull();
  expect(ready).not.toHaveBeenCalled();
  const png = blobs.get(image.getAttribute("src")!)!;
  expect(new Uint8Array(await blobBytes(png))).toEqual(initial.bytes);
  await load(image, initial);
  expect(ready).toHaveBeenCalledExactlyOnceWith(initial);
  const link = screen.getByRole("link", { name: m.json });
  const text = new TextDecoder().decode(await blobBytes(blobs.get(link.getAttribute("href")!)!));
  expect(importImage(text)).toEqual(initial.controls);
  expect(screen.getByRole("link", { name: m.png })).toHaveAttribute("download", "fluctara-chladni.png");
  view.rerender(<Result output={initial} m={m} edited={true} ready={ready} />);
  expect(screen.getByText(m.edited)).toBeVisible();
  expect(screen.getByRole("link", { name: m.json })).toHaveAttribute("href", link.getAttribute("href"));
  view.unmount();
  expect(blobs.size).toBe(0);
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
});

it.each(["width", "height", "error"] as const)("a %s decode failure removes downloads and never qualifies the output for saving", async (fault) => {
  const ready = vi.fn();
  render(<Result output={initial} m={m} edited={false} ready={ready} />);
  const image = await screen.findByRole("img");
  if (fault === "error") fireEvent.error(image);
  else await load(image, initial, fault === "width" ? 15 : 16, fault === "height" ? 7 : 8);
  expect(screen.getByRole("alert")).toHaveTextContent(m.failed);
  expect(screen.queryByRole("link")).toBeNull();
  expect(ready).not.toHaveBeenCalled();
});

it("revokes an old pair and requires decoding the replacement before enabling its own downloads", async () => {
  const ready = vi.fn();
  const view = render(<Result output={initial} m={m} edited={false} ready={ready} />);
  await load(await screen.findByRole("img"), initial);
  const old = screen.getByRole("link", { name: m.png }).getAttribute("href")!;
  view.rerender(<Result output={replacement} m={m} edited={false} ready={ready} />);
  expect(screen.queryByRole("link")).toBeNull();
  const image = await screen.findByRole("img");
  expect(blobs.has(old)).toBe(false);
  expect(image).toHaveAttribute("alt", m.kinds.faraday);
  await load(image, replacement);
  expect(ready).toHaveBeenLastCalledWith(replacement);
  expect(screen.getByRole("link", { name: m.png })).toHaveAttribute("download", "fluctara-faraday.png");
  view.rerender(<Result output={null} m={m} edited={false} ready={ready} />);
  expect(screen.getByText(m.noResult)).toBeVisible();
  expect(blobs.size).toBe(0);
});

it("does not publish a queued object URL after the result is unmounted", async () => {
  const ready = vi.fn();
  const view = render(<Result output={initial} m={m} edited={false} ready={ready} />);
  view.unmount();
  await act(async () => { await Promise.resolve(); });
  await waitFor(() => expect(blobs.size).toBe(0));
  expect(ready).not.toHaveBeenCalled();
});
