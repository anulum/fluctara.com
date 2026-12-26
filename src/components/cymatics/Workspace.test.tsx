// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real SQL and HTTP cymatics workspace interactions
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { startRuntime, stopRuntime, selectAccount, runtimeFetch, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { Workspace } from "./Workspace";
import { cymaticsApi, imageExport, importImage } from "@/lib/cymatics/client";
import { cymaticsMessages } from "@/lib/cymatics/messages";
import { defaultControls, defaultStudy, KINDS } from "@/lib/cymatics/contracts";

const m = cymaticsMessages("en");
const blobs = new Map<string, Blob>();
let serial = 0;
const signal = () => new AbortController().signal;
const button = (name: string) => screen.getByRole("button", { name });
const edit = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
beforeAll(() => startRuntime(), 120_000); afterAll(stopRuntime, 120_000);
beforeEach(async () => {
  selectAccount(0); await cymaticsApi.remove(signal());
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn((blob: Blob) => { const url = `blob:cymatics-${++serial}`; blobs.set(url, blob); return url; }) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn((url: string) => blobs.delete(url)) });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); globalThis.fetch = runtimeFetch; selectAccount(0); blobs.clear(); });

async function ready() { await waitFor(() => expect(button(m.render)).toBeEnabled()); }
async function open() {
  render(<Workspace m={m} />);
  await act(waitForRuntimeRequests);
  await ready();
}
async function decodeDisplayed() {
  const image = await screen.findByRole("img");
  const blob = blobs.get(image.getAttribute("src")!)!;
  const bytes = await new Promise<ArrayBuffer>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as ArrayBuffer); reader.readAsArrayBuffer(blob); });
  const view = new DataView(bytes);
  Object.defineProperty(image, "naturalWidth", { configurable: true, value: view.getUint32(16) });
  Object.defineProperty(image, "naturalHeight", { configurable: true, value: view.getUint32(20) });
  await act(async () => { fireEvent.load(image); }); await ready();
}
async function exported() {
  const link = screen.getByRole("link", { name: m.json });
  const blob = blobs.get(link.getAttribute("href")!)!;
  return new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as string); reader.readAsText(blob); });
}

it("renders every actual study through the full form and preserves frozen downloads after edits", async () => {
  await open(); edit(m.width, "32"); edit(m.height, "16");
  for (const kind of KINDS) {
    fireEvent.change(screen.getByLabelText(m.kind), { target: { value: kind } });
    fireEvent.click(button(m.render));
    await act(waitForRuntimeRequests);
    await screen.findByRole("heading", { name: `${m.displayed} · ${m.kinds[kind]}` });
    await decodeDisplayed();
    expect(importImage(await exported()).study.kind).toBe(kind);
  }
  fireEvent.change(screen.getByLabelText(m.kind), { target: { value: "chladni" } });
  fireEvent.click(button(m.render)); await act(waitForRuntimeRequests);
  await screen.findByRole("heading", { name: `${m.displayed} · ${m.kinds.chladni}` }); await decodeDisplayed();
  const original = await exported();
  edit("m", "7"); expect(screen.getByText(m.edited)).toBeVisible();
  expect(await exported()).toBe(original);
  fireEvent.click(button(m.save)); await act(waitForRuntimeRequests); await screen.findByText(m.saved);
  expect((await cymaticsApi.load(signal()))?.image.study).toMatchObject({ kind: "chladni", m: 3 });
  fireEvent.click(button(m.load)); await act(waitForRuntimeRequests); await ready(); expect(screen.getByLabelText("m", { exact: true })).toHaveValue(3);
  fireEvent.click(button(m.remove)); await act(waitForRuntimeRequests); await screen.findByText(m.removed);
  expect(await cymaticsApi.load(signal())).toBeNull();
});

it("retains valid settings through a failed write and requires a real reload to resolve uncertainty", async () => {
  await open(); edit(m.width, "16"); edit(m.height, "8");
  fireEvent.click(button(m.render)); await decodeDisplayed();
  fireEvent.click(button(m.save)); await screen.findByText(m.saved);
  const retained = await cymaticsApi.load(signal());
  vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("Owned transport fault"));
  fireEvent.click(button(m.remove)); await screen.findByText(m.unknown);
  expect(button(m.save)).toBeDisabled(); expect(button(m.remove)).toBeDisabled();
  vi.restoreAllMocks(); globalThis.fetch = runtimeFetch;
  expect(await cymaticsApi.load(signal())).toEqual(retained);
  fireEvent.click(button(m.load)); await screen.findByText(m.saved);
  expect(button(m.remove)).toBeEnabled();
});

it("names the plan when the server refuses a study to an account without it", async () => {
  selectAccount(2);
  await open();
  fireEvent.click(button(m.render));
  expect(await screen.findByRole("alert")).toHaveTextContent(m.planRequired);
  expect(screen.getByRole("status")).toHaveTextContent(m.absent);
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});

it("cancels an outstanding real render without accepting its late result", async () => {
  await open();
  let release: (() => void) | null = null;
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    await new Promise<void>((done) => { release = done; });
    return response;
  };
  fireEvent.click(button(m.render)); await waitFor(() => expect(release).not.toBeNull());
  fireEvent.click(button(m.cancel));
  await act(async () => { release!(); });
  expect(screen.queryByRole("img")).toBeNull(); expect(button(m.render)).toBeEnabled();
});

it.each(["catalogue", "workspace"] as const)("keeps the workspace usable after an initial %s request fails and restores actual retained controls", async (route) => {
  const image = { ...defaultControls(), width: 16, height: 8, study: defaultStudy("faraday") };
  await cymaticsApi.save(image, signal());
  globalThis.fetch = async (input, init) => {
    if (String(input).endsWith(`/cymatics/${route}`)) throw new TypeError("Owned initial transport fault");
    return runtimeFetch(input, init);
  };
  await open();
  expect(screen.getByRole("alert")).toHaveTextContent(m.failed);
  if (route === "workspace") {
    expect(screen.getByText(m.unknown)).toBeVisible();
    expect(button(m.save)).toBeDisabled(); expect(button(m.remove)).toBeDisabled();
  } else {
    expect(screen.getByLabelText(m.kind)).toHaveValue("faraday");
    expect(screen.getByLabelText(m.preset)).toBeDisabled();
  }
  globalThis.fetch = runtimeFetch;
  fireEvent.click(button(m.load)); await screen.findByText(m.saved);
  expect(screen.getByLabelText(m.kind)).toHaveValue("faraday");
  expect(screen.getByLabelText(m.width)).toHaveValue(16);
  expect(screen.queryByRole("alert")).toBeNull();
});

function replayFile(text: string): File {
  const file = new File([text], "private-study.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: () => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  }) });
  return file;
}

it("imports the actual exported controls without rendering and refuses malformed or oversized replays", async () => {
  const next = { ...defaultControls(), study: defaultStudy("lissajous"), width: 16, height: 8 };
  const actual = imageExport(await cymaticsApi.render(next, signal()));
  await open();
  fireEvent.change(screen.getByLabelText(m.import), { target: { files: [replayFile(actual)] } });
  await screen.findByText(m.imported);
  expect(screen.getByLabelText(m.kind)).toHaveValue("lissajous");
  expect(screen.getByLabelText(m.width)).toHaveValue(16);
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByLabelText(m.consent)).not.toBeChecked();
  for (const text of ["{", actual.padEnd(8 * 1024 * 1024 + 1, " ")]) {
    fireEvent.change(screen.getByLabelText(m.import), { target: { files: [replayFile(text)] } });
    await screen.findByRole("alert"); await ready();
    expect(screen.getByLabelText(m.kind)).toHaveValue("lissajous");
    expect(screen.queryByText(m.imported)).toBeNull();
  }
  fireEvent.change(screen.getByLabelText(m.import), { target: { files: [] } });
  expect(screen.getByLabelText(m.kind)).toHaveValue("lissajous");
});

it("cancels an explicit file read and discards its late valid import", async () => {
  const next = { ...defaultControls(), study: defaultStudy("faraday"), width: 16, height: 8 };
  const text = imageExport(await cymaticsApi.render(next, signal()));
  let release: (() => void) | null = null;
  const file = new File([text], "late-private.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: () => new Promise<string>((resolve) => { release = () => resolve(text); }) });
  await open();
  fireEvent.change(screen.getByLabelText(m.import), { target: { files: [file] } });
  await waitFor(() => expect(release).not.toBeNull());
  fireEvent.click(button(m.cancel));
  await act(async () => { release!(); });
  expect(screen.getByLabelText(m.kind)).toHaveValue("chladni");
  expect(screen.queryByText(m.imported)).toBeNull();
});

it.each(["save", "remove"] as const)("a canceled actual %s has unknown UI state until reload rather than pretending the SQL write rolled back", async (operation) => {
  await open(); edit(m.width, "16"); edit(m.height, "8");
  fireEvent.click(button(m.render)); await decodeDisplayed();
  if (operation === "remove") { fireEvent.click(button(m.save)); await screen.findByText(m.saved); }
  let release: (() => void) | null = null;
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    await new Promise<void>((resolve) => { release = resolve; });
    return response;
  };
  fireEvent.click(button(m[operation]));
  await waitFor(() => expect(release).not.toBeNull());
  fireEvent.click(button(m.cancel));
  expect(screen.getByText(m.unknown)).toBeVisible();
  expect(button(m.save)).toBeDisabled(); expect(button(m.remove)).toBeDisabled();
  await act(async () => { release!(); });
  globalThis.fetch = runtimeFetch;
  const committed = await cymaticsApi.load(signal());
  if (operation === "save") expect(committed?.image.width).toBe(16);
  else expect(committed).toBeNull();
  fireEvent.click(button(m.load));
  await screen.findByText(operation === "save" ? m.saved : m.absent);
  expect(button(m.render)).toBeEnabled();
});

it("serialises repeated form submission while one actual render is outstanding", async () => {
  await open(); edit(m.width, "16"); edit(m.height, "8");
  let release: (() => void) | null = null;
  let requests = 0;
  globalThis.fetch = async (input, init) => {
    requests++;
    const response = await runtimeFetch(input, init);
    await new Promise<void>((resolve) => { release = resolve; });
    return response;
  };
  const form = button(m.render).closest("form")!;
  act(() => { fireEvent.submit(form); fireEvent.submit(form); });
  await waitFor(() => expect(release).not.toBeNull());
  expect(requests).toBe(1);
  await act(async () => { release!(); });
  await decodeDisplayed();
  expect(button(m.save)).toBeEnabled();
});
