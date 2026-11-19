// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Local audio selection and consent lifecycle
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defaultControls, defaultStudy } from "@/lib/cymatics/contracts";
import { cymaticsMessages } from "@/lib/cymatics/messages";
import { AudioFollow } from "./AudioFollow";

const m = cymaticsMessages("en");
const wav = new Uint8Array(readFileSync("tests/fixtures/studio-binaural.wav"));
const file = (name: string) => new File([wav.buffer], name, { type: "audio/wav" });
const blobs = new Set<string>();
let serial = 0;
let motion: EventTarget & { matches: boolean };
beforeEach(() => {
  motion = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => motion);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch");
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => {
    const url = `blob:local-follow-${++serial}`; blobs.add(url); return url;
  }) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn((url: string) => blobs.delete(url)) });
});
afterEach(() => { cleanup(); blobs.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete document.documentElement.dataset.reduceMotion; });

const checkbox = () => screen.getByRole("checkbox", { name: m.consent });
const choose = (name: string) => fireEvent.change(screen.getByLabelText(m.audioFile), { target: { files: [file(name)] } });

it("keeps the actual local WAV private and requires deliberate consent without starting transport", async () => {
  const receive = vi.fn();
  const view = render(<AudioFollow base={defaultControls()} m={m} receive={receive} disabled={false} />);
  expect(checkbox()).toBeDisabled();
  choose("first-private.wav");
  await waitFor(() => expect(checkbox()).toBeEnabled());
  expect(screen.getByText("first-private.wav")).toBeVisible();
  expect(document.querySelector("audio")).toHaveAttribute("src", Array.from(blobs)[0]);
  expect(screen.getByRole("button", { name: m.play })).toBeEnabled();
  expect(checkbox()).not.toBeChecked();
  fireEvent.click(checkbox());
  expect(checkbox()).toBeChecked();
  expect(globalThis.fetch).not.toHaveBeenCalled();
  expect(receive).not.toHaveBeenCalled();
  const previous = Array.from(blobs)[0];
  choose("second-private.wav");
  expect(checkbox()).not.toBeChecked();
  expect(blobs.has(previous)).toBe(false);
  expect(blobs.size).toBe(1);
  fireEvent.change(screen.getByLabelText(m.audioFile), { target: { files: [] } });
  expect(document.querySelector("audio")).toBeNull();
  expect(checkbox()).toBeDisabled();
  expect(blobs.size).toBe(0);
  view.unmount();
});

it("revokes selected consent on app and OS motion changes and never restores it automatically", async () => {
  render(<AudioFollow base={defaultControls()} m={m} receive={vi.fn()} disabled={false} />);
  choose("motion-private.wav");
  await waitFor(() => expect(checkbox()).toBeEnabled());
  fireEvent.click(checkbox());
  await act(async () => { document.documentElement.dataset.reduceMotion = "true"; });
  expect(checkbox()).not.toBeChecked();
  expect(checkbox()).toBeDisabled();
  expect(screen.getByText(m.blocked)).toBeVisible();
  await act(async () => { delete document.documentElement.dataset.reduceMotion; });
  expect(checkbox()).toBeEnabled();
  expect(checkbox()).not.toBeChecked();
  fireEvent.click(checkbox());
  act(() => { motion.matches = true; motion.dispatchEvent(new Event("change")); });
  expect(checkbox()).not.toBeChecked();
  expect(screen.getByRole("button", { name: m.play })).toBeDisabled();
  act(() => { motion.matches = false; motion.dispatchEvent(new Event("change")); });
  expect(checkbox()).not.toBeChecked();
  expect(globalThis.fetch).not.toHaveBeenCalled();
});

it("admits follow only for declared mappings and invalidates consent when controls change", async () => {
  const base = defaultControls();
  const view = render(<AudioFollow base={base} m={m} receive={vi.fn()} disabled={false} />);
  choose("mapping-private.wav");
  await waitFor(() => expect(checkbox()).toBeEnabled());
  fireEvent.click(checkbox());
  for (const kind of ["lissajous", "oscilloscope", "scpn"] as const) {
    view.rerender(<AudioFollow base={{ ...base, study: defaultStudy(kind) }} m={m} receive={vi.fn()} disabled={false} />);
    expect(checkbox()).toBeDisabled();
    expect(checkbox()).not.toBeChecked();
  }
  for (const kind of ["chladni", "faraday", "spectrum"] as const) {
    view.rerender(<AudioFollow base={{ ...base, study: defaultStudy(kind) }} m={m} receive={vi.fn()} disabled={false} />);
    expect(checkbox()).toBeEnabled();
    expect(checkbox()).not.toBeChecked();
  }
  view.rerender(<AudioFollow base={base} m={m} receive={vi.fn()} disabled={true} />);
  expect(screen.getByLabelText(m.audioFile)).toBeDisabled();
  expect(checkbox()).toBeDisabled();
});

it("releases the selected local object URL and subscriptions on unmount", async () => {
  const view = render(<AudioFollow base={defaultControls()} m={m} receive={vi.fn()} disabled={false} />);
  choose("unmount-private.wav");
  await waitFor(() => expect(checkbox()).toBeEnabled());
  view.unmount();
  expect(blobs.size).toBe(0);
  expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith(`blob:local-follow-${serial}`);
  act(() => { motion.dispatchEvent(new Event("change")); });
});

it("allows local 60/120 FPS isoluminant field consent on all studies including SCPN without network calls", async () => {
  const scpnControls = { ...defaultControls(), study: defaultStudy("scpn") };
  render(<AudioFollow base={scpnControls} m={m} receive={vi.fn()} disabled={false} />);
  choose("scpn-local.wav");
  const localBox = screen.getByRole("checkbox", { name: m.liveFieldConsent });
  await waitFor(() => expect(localBox).toBeEnabled());
  expect(checkbox()).toBeDisabled();

  fireEvent.click(localBox);
  expect(localBox).toBeChecked();
  fireEvent.click(localBox);
  expect(localBox).not.toBeChecked();

  const phaseSlider = screen.getByRole("slider", { name: m.phaseOffset });
  fireEvent.change(phaseSlider, { target: { value: "60" } });
  expect(screen.getByText("60°")).toBeVisible();
  expect(globalThis.fetch).not.toHaveBeenCalled();
});
