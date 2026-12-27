// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual native geometry workbench in Chromium
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";
import { ssgfApi } from "@/lib/ssgf/client";
import { ssgfMessages } from "@/lib/ssgf/messages";
import { Workspace } from "./Workspace";

const messages = ssgfMessages("en");
const signal = () => new AbortController().signal;
const button = (region: HTMLElement, name: string) => within(region).getByRole("button", { name });
beforeEach(async () => { await commands.selectCymaticsAccount(0); await commands.faultSsgfStream("none"); await ssgfApi.reset(signal()); await ssgfApi.remove(signal()); });
afterEach(async () => { cleanup(); vi.restoreAllMocks(); await commands.faultSsgfStream("none"); });

it("runs the complete account and independent connection lifecycles on the actual engine", async () => {
  render(<Workspace messages={messages} />);
  await waitFor(() => expect(screen.getByRole("button", { name: messages.save })).toBeEnabled());
  const rest = screen.getByRole("region", { name: messages.rest });
  const stream = screen.getByRole("region", { name: messages.stream });
  expect(button(rest, messages.step)).toBeDisabled();
  expect(button(stream, messages.step)).toBeDisabled();
  fireEvent.change(screen.getByLabelText(messages.seed, { exact: true }), { target: { value: "18446744073709551615" } });
  fireEvent.change(screen.getByLabelText(messages.micro, { exact: true }), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText(messages.outer, { exact: true }), { target: { value: "2" } });
  fireEvent.click(button(rest, messages.initialise));
  await waitFor(() => expect(within(rest).getByText(/Completed cycles: 0/)).toBeVisible());
  fireEvent.click(button(rest, messages.step));
  await waitFor(() => expect(within(rest).getByText(/Completed cycles: 2/)).toBeVisible());
  expect(within(rest).getAllByRole("columnheader")).toHaveLength(12);
  fireEvent.click(button(rest, messages.state));
  await waitFor(() => expect(button(rest, messages.audio)).toBeEnabled());
  fireEvent.click(button(rest, messages.audio));
  await waitFor(() => expect(button(rest, messages.audio)).toBeEnabled());
  expect(within(rest).getByRole("heading", { name: messages.nativeIntent })).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: messages.save }));
  await screen.findByText(messages.notices.saved, { exact: true });
  expect((await ssgfApi.load(signal()))?.seed_decimal).toBe("18446744073709551615");
  fireEvent.click(button(stream, messages.connect));
  await waitFor(() => expect(button(stream, messages.initialise)).toBeEnabled());
  fireEvent.click(button(stream, messages.initialise));
  await waitFor(() => expect(within(stream).getByText(/Completed cycles: 0/)).toBeVisible());
  fireEvent.click(button(stream, messages.step));
  await waitFor(() => expect(within(stream).getByText(/Completed cycles: 2/)).toBeVisible());
  expect((await ssgfApi.state(signal())).step_count).toBe(2);
  expect(within(stream).getByRole("table").textContent).toBe(within(rest).getByRole("table").textContent);
  for (const scope of ["account-rest", "connection-stream"] as const) {
    fireEvent.change(screen.getByLabelText(messages.exportScope), { target: { value: scope } });
    await commands.prepareSsgfDownload();
    fireEvent.click(screen.getByRole("button", { name: messages.export }));
    const downloaded = await commands.readSsgfDownload();
    expect(downloaded.filename).toBe("fluctara-ssgf-" + scope + ".json");
    expect(downloaded.receipt).toMatchObject({ scope, initialisation: { seed_decimal: "18446744073709551615" },
      logs: [{ step: 0 }, { step: 1 }], state: { step_count: 2 }, physiological_measurement: false, emitted_audio: false, geometry_persisted: false });
  }
  fireEvent.click(button(stream, messages.audio));
  await waitFor(() => expect(button(stream, messages.reset)).toBeEnabled());
  fireEvent.click(button(stream, messages.reset));
  await waitFor(() => expect(within(stream).queryByRole("table")).toBeNull());
  fireEvent.click(button(stream, messages.audio));
  await screen.findByText(messages.notices.needsInit, { exact: true });
  fireEvent.click(button(stream, messages.disconnect));
  await waitFor(() => expect(button(stream, messages.connect)).toBeEnabled());
  fireEvent.click(button(stream, messages.connect));
  await waitFor(() => expect(button(stream, messages.initialise)).toBeEnabled());
  expect(within(stream).getByText(messages.empty)).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: messages.defaults }));
  expect(screen.getByLabelText(messages.seed, { exact: true })).toHaveValue("42");
  fireEvent.click(screen.getByRole("button", { name: messages.load }));
  await waitFor(() => expect(screen.getByLabelText(messages.seed, { exact: true })).toHaveValue("18446744073709551615"));
  fireEvent.click(screen.getByRole("button", { name: messages.remove }));
  await screen.findByText(messages.notices.removed, { exact: true });
  expect(await ssgfApi.load(signal())).toBeNull();
  expect((await ssgfApi.state(signal())).step_count).toBe(2);
  fireEvent.click(button(rest, messages.reset));
  await waitFor(() => expect(within(rest).queryByRole("table")).toBeNull());
  fireEvent.click(button(rest, messages.state));
  await waitFor(() => expect(within(rest).getByText(/Completed cycles: 0/)).toBeVisible());
  expect(within(rest).getByText(messages.unknown)).toBeVisible();
}, 30_000);

it("refuses invalid stream drafts and ignores stale controls after an explicit disconnect", async () => {
  render(<Workspace messages={messages} />);
  await waitFor(() => expect(screen.getByRole("button", { name: messages.save })).toBeEnabled());
  const stream = screen.getByRole("region", { name: messages.stream });
  fireEvent.click(button(stream, messages.connect));
  await waitFor(() => expect(button(stream, messages.initialise)).toBeEnabled());
  fireEvent.change(screen.getByLabelText(messages.seed), { target: { value: "01" } });
  fireEvent.click(button(stream, messages.initialise));
  expect(screen.getByRole("status")).toHaveTextContent(messages.notices.invalid);
  fireEvent.change(screen.getByLabelText(messages.seed), { target: { value: "42" } });
  fireEvent.change(screen.getByLabelText(messages.micro), { target: { value: "1" } });
  fireEvent.click(button(stream, messages.initialise));
  await waitFor(() => expect(button(stream, messages.step)).toBeEnabled());
  fireEvent.change(screen.getByLabelText(messages.seed), { target: { value: "01" } });
  fireEvent.click(button(stream, messages.step));
  expect(screen.getByRole("status")).toHaveTextContent(messages.notices.invalid);
  fireEvent.change(screen.getByLabelText(messages.seed), { target: { value: "42" } });
  act(() => {
    fireEvent.click(button(stream, messages.disconnect));
    fireEvent.click(button(stream, messages.audio));
    fireEvent.click(button(stream, messages.reset));
    fireEvent.click(button(stream, messages.initialise));
    fireEvent.click(button(stream, messages.step));
  });
  expect(button(stream, messages.connect)).toBeEnabled();
  expect(screen.getByRole("status")).toHaveTextContent(messages.notices.disconnected);
});

it("cancels a withheld actual native stream receipt and discards that connection's observations", async () => {
  const view = render(<Workspace messages={messages} />);
  await waitFor(() => expect(screen.getByRole("button", { name: messages.save })).toBeEnabled());
  const stream = screen.getByRole("region", { name: messages.stream });
  fireEvent.click(button(stream, messages.connect));
  await waitFor(() => expect(button(stream, messages.initialise)).toBeEnabled());
  fireEvent.click(button(stream, messages.initialise));
  await waitFor(() => expect(button(stream, messages.audio)).toBeEnabled());
  await commands.faultSsgfStream("timeout");
  fireEvent.click(button(stream, messages.audio));
  await expect.poll(() => commands.observedSsgfFrames()).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: messages.cancel }));
  expect(within(stream).getByText(messages.empty)).toBeVisible();
  expect(button(stream, messages.connect)).toBeEnabled();
  await commands.faultSsgfStream("none");
  fireEvent.click(button(stream, messages.connect));
  await waitFor(() => expect(button(stream, messages.initialise)).toBeEnabled());
  view.unmount();
});

it("reports explicit browser export failures and removes its owned anchor and resource", async () => {
  render(<Workspace messages={messages} />);
  await waitFor(() => expect(screen.getByRole("button", { name: messages.save })).toBeEnabled());
  const rest = screen.getByRole("region", { name: messages.rest });
  fireEvent.click(button(rest, messages.state));
  await waitFor(() => expect(screen.getByRole("button", { name: messages.export })).toBeEnabled());
  const allocate = vi.spyOn(URL, "createObjectURL").mockImplementationOnce(() => { throw new Error("Browser object URL unavailable"); });
  fireEvent.click(screen.getByRole("button", { name: messages.export }));
  expect(screen.getByRole("status")).toHaveTextContent(messages.notices.exportFailed);
  allocate.mockRestore();
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementationOnce(() => { throw new Error("Browser download denied"); });
  fireEvent.click(screen.getByRole("button", { name: messages.export }));
  await expect.poll(() => revoke.mock.calls.length).toBe(1);
  expect(document.querySelector("a[download]")).toBeNull();
});

it("names the plan when the server refuses the connection to an account without it", async () => {
  await commands.selectCymaticsAccount(2);
  render(<Workspace messages={messages} />);
  await waitFor(() => expect(screen.getByRole("button", { name: messages.save })).toBeEnabled());
  const stream = screen.getByRole("region", { name: messages.stream });
  fireEvent.click(button(stream, messages.connect));
  await screen.findByText(messages.notices.planRequired, { exact: true });
  await waitFor(() => expect(button(stream, messages.connect)).toBeEnabled());
  expect(button(stream, messages.initialise)).toBeDisabled();
});
