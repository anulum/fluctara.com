// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native worklet playback with actual account admission
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { ArsisClient } from "@/lib/arsis/client";
import { arsisMessages } from "@/lib/arsis/messages";
import { ListeningClient } from "@/lib/listening-client";
import { TonePlayer } from "./TonePlayer";

const integrity = vi.hoisted(() => ({ verifyRuntimeModule: vi.fn(async (path: string) => path) }));
vi.mock("@/lib/module-integrity", () => integrity);

const m = arsisMessages("en"); const signal = () => new AbortController().signal;
const button = (name: string) => page.getByRole("button", { name, exact: true });
afterEach(cleanup);

it("plays an explicitly chosen declared tone through the actual worklet and counts one real start", async () => {
  const account = await commands.selectCymaticsAccount(2); const api = new ArsisClient(account.id);
  const catalogue = await api.catalogue(signal()); const listening = new ListeningClient(account.id);
  const before = await listening.refresh();
  const view = render(<TonePlayer account={account.id} protocol={catalogue.protocols[0]} m={m} />);
  await page.getByLabelText(m.minutes, { exact: true }).fill("1");
  await button(m.play).click(); await expect.element(button(m.pause)).toBeEnabled();
  await expect.poll(() => document.querySelector('input[aria-label="Playback position"]')?.getAttribute("value")).not.toBe("0");
  expect((await listening.refresh()).usage.used).toBe(before.usage.used + 1);
  await button(m.pause).click(); await expect.element(button(m.resume)).toBeEnabled();
  await button(m.resume).click(); await expect.element(button(m.pause)).toBeEnabled();
  expect((await listening.refresh()).usage.used).toBe(before.usage.used + 1);
  const pause = screen.getByRole("button", { name: m.pause }), stop = screen.getByRole("button", { name: m.stop }), seek = screen.getByLabelText(m.seek);
  const originalGain = AudioContext.prototype.createGain;
  AudioContext.prototype.createGain = () => { throw new Error("Injected queued native seek failure"); };
  try {
    act(() => { fireEvent.change(seek, { target: { value: "1000" } }); fireEvent.click(stop); fireEvent.click(pause); });
  } finally { AudioContext.prototype.createGain = originalGain; }
  await expect.element(button(m.play)).toBeEnabled();
  await expect.element(page.getByText(m.stopped, { exact: true })).toBeVisible();
  expect(screen.queryByText(m.playbackFailed)).toBeNull();
  view.unmount();
});

it("changes the chosen tone type only while idle and runs actual isochronic output", async () => {
  const account = await commands.selectCymaticsAccount(3); const catalogue = await new ArsisClient(account.id).catalogue(signal());
  const listening = new ListeningClient(account.id), before = await listening.refresh();
  render(<TonePlayer account={account.id} protocol={catalogue.protocols[1]} m={m} />);
  await page.getByLabelText(m.minutes, { exact: true }).fill("1");
  await page.getByLabelText(m.method).selectOptions("isochronic");
  await button(m.play).click(); await expect.element(button(m.pause)).toBeEnabled();
  await expect.poll(async () => (await listening.refresh()).usage.used).toBe(before.usage.used + 1);
  await expect.element(page.getByLabelText(m.method)).toBeDisabled();
  await expect.element(page.getByLabelText(m.minutes, { exact: true })).toBeDisabled();
  await button(m.stop).click(); await expect.element(page.getByLabelText(m.method)).toBeEnabled();
});

it("changes level, balance and seek on the real graph, then reaches its actual scheduled end", async () => {
  const account = await commands.selectCymaticsAccount(2); const catalogue = await new ArsisClient(account.id).catalogue(signal());
  render(<TonePlayer account={account.id} protocol={catalogue.protocols[0]} m={m} />);
  fireEvent.change(screen.getByLabelText(m.volume), { target: { value: "0.2" } });
  fireEvent.change(screen.getByLabelText(m.balance), { target: { value: "-0.5" } });
  await page.getByLabelText(m.minutes, { exact: true }).fill("1"); await button(m.play).click(); await expect.element(button(m.pause)).toBeEnabled();
  fireEvent.change(screen.getByLabelText(m.volume), { target: { value: "0.1" } });
  fireEvent.change(screen.getByLabelText(m.balance), { target: { value: "0.5" } });
  fireEvent.change(screen.getByLabelText(m.seek), { target: { value: "59900" } });
  await expect.element(page.getByText(m.complete, { exact: true })).toBeVisible();
  await expect.element(page.getByLabelText(m.method)).toBeEnabled();
});

it("refuses an empty duration and actual anonymous admission without creating a playable graph", async () => {
  const account = await commands.selectCymaticsAccount(2); const catalogue = await new ArsisClient(account.id).catalogue(signal());
  render(<TonePlayer account={account.id} protocol={catalogue.protocols[0]} m={m} />);
  await page.getByLabelText(m.minutes, { exact: true }).fill(""); await button(m.play).click();
  await expect.element(page.getByText(m.playbackFailed)).toBeVisible();
  await page.getByLabelText(m.minutes, { exact: true }).fill("1"); await commands.clearArsisAccount();
  await button(m.play).click(); await expect.element(page.getByText(m.playbackFailed)).toBeVisible();
  await expect.element(page.getByLabelText(m.method)).toBeDisabled();
  await commands.selectCymaticsAccount(2); await button(m.play).click();
  await expect.element(button(m.pause)).toBeEnabled(); await button(m.stop).click();
});

it("cancels a late actual admission after Stop and does not consume a start", async () => {
  const account = await commands.selectCymaticsAccount(3); const catalogue = await new ArsisClient(account.id).catalogue(signal());
  const listening = new ListeningClient(account.id), before = await listening.refresh();
  const nativeFetch = globalThis.fetch; let release!: () => void, arrived = false;
  globalThis.fetch = async (input, init) => {
    const response = await nativeFetch(input, init);
    if (String(input).endsWith("/listening/admissions")) { expect(response.status).toBe(200); arrived = true; await new Promise<void>((done) => { release = done; }); }
    return response;
  };
  try {
    render(<TonePlayer account={account.id} protocol={catalogue.protocols[0]} m={m} />);
    await page.getByLabelText(m.minutes, { exact: true }).fill("1");
    const play = screen.getByRole("button", { name: m.play });
    act(() => { fireEvent.click(play); fireEvent.click(play); });
    await expect.poll(() => arrived).toBe(true); await button(m.stop).click(); release();
    await expect.element(page.getByText(m.stopped, { exact: true })).toBeVisible();
    await expect.poll(async () => (await listening.refresh()).usage.used, { timeout: 5000 }).toBe(before.usage.used);
  } finally { globalThis.fetch = nativeFetch; release?.(); }
});

it("announces native graph setup, pause, resume, seek and routing failures without claiming success", async () => {
  const account = await commands.selectCymaticsAccount(3); const catalogue = await new ArsisClient(account.id).catalogue(signal());
  render(<TonePlayer account={account.id} protocol={catalogue.protocols[0]} m={m} />);
  await page.getByLabelText(m.minutes, { exact: true }).fill("1");
  const originalGain = AudioContext.prototype.createGain;
  AudioContext.prototype.createGain = () => { throw new Error("Injected native graph refusal"); };
  try {
    await commands.watchRoutingAdmission(); await button(m.play).click();
    expect(await commands.waitRoutingAdmission()).toBe(200);
    await expect.element(page.getByText(m.playbackFailed)).toBeVisible();
  }
  finally { AudioContext.prototype.createGain = originalGain; }
  await commands.watchRoutingAdmission(); await button(m.play).click();
  expect(await commands.waitRoutingAdmission()).toBe(200);
  await expect.element(button(m.pause)).toBeEnabled();
  const originalSuspend = AudioContext.prototype.suspend;
  AudioContext.prototype.suspend = () => Promise.reject(new Error("Injected native suspension refusal"));
  try { await button(m.pause).click(); await expect.element(page.getByText(m.playbackFailed)).toBeVisible(); }
  finally { AudioContext.prototype.suspend = originalSuspend; }
  await button(m.pause).click(); await expect.element(button(m.resume)).toBeEnabled();
  const originalResume = AudioContext.prototype.resume;
  AudioContext.prototype.resume = () => Promise.reject(new Error("Injected native resume refusal"));
  try { await button(m.resume).click(); await expect.element(page.getByText(m.playbackFailed)).toBeVisible(); }
  finally { AudioContext.prototype.resume = originalResume; }
  await button(m.resume).click(); await expect.element(button(m.pause)).toBeEnabled();
  const originalRamp = AudioParam.prototype.linearRampToValueAtTime;
  AudioParam.prototype.linearRampToValueAtTime = () => { throw new Error("Injected native route refusal"); };
  try { fireEvent.change(screen.getByLabelText(m.balance), { target: { value: "0.4" } }); await expect.element(page.getByText(m.playbackFailed)).toBeVisible(); }
  finally { AudioParam.prototype.linearRampToValueAtTime = originalRamp; }
  AudioContext.prototype.createGain = () => { throw new Error("Injected native seek refusal"); };
  try { fireEvent.change(screen.getByLabelText(m.seek), { target: { value: "1000" } }); await expect.element(page.getByText(m.playbackFailed)).toBeVisible(); }
  finally { AudioContext.prototype.createGain = originalGain; }
  await button(m.stop).click();
});

it.each(["resolve", "reject"] as const)("disposes an actual in-flight worklet load before its late %s result", async (outcome) => {
  const account = await commands.selectCymaticsAccount(3); const catalogue = await new ArsisClient(account.id).catalogue(signal());
  const listening = new ListeningClient(account.id), before = await listening.refresh();
  const originalModule = AudioWorklet.prototype.addModule, nativeFetch = globalThis.fetch;
  let release!: () => void, arrived = false, cancellationFailed = false;
  AudioWorklet.prototype.addModule = async function (...args) {
    await originalModule.apply(this, args); arrived = true;
    await new Promise<void>((done) => { release = done; });
    if (outcome === "reject") throw new Error("Injected late native module failure");
  };
  globalThis.fetch = async (input, init) => {
    const response = await nativeFetch(input, init);
    if (String(input).endsWith("/cancel") && outcome === "reject") { cancellationFailed = true; throw new Error("Injected lost actual cancellation acknowledgement"); }
    return response;
  };
  try {
    render(<TonePlayer account={account.id} protocol={catalogue.protocols[0]} m={m} />);
    await page.getByLabelText(m.minutes, { exact: true }).fill("1"); await button(m.play).click();
    await expect.poll(() => arrived, { timeout: 5000 }).toBe(true); await button(m.stop).click(); release();
    await expect.element(page.getByText(m.stopped, { exact: true })).toBeVisible();
    if (outcome === "reject") await expect.poll(() => cancellationFailed, { timeout: 5000 }).toBe(true);
    await expect.poll(async () => (await listening.refresh()).usage.used, { timeout: 5000 }).toBe(before.usage.used);
    expect(screen.queryByText(m.playing)).toBeNull(); expect(screen.queryByText(m.playbackFailed)).toBeNull();
  } finally { AudioWorklet.prototype.addModule = originalModule; globalThis.fetch = nativeFetch; release?.(); }
});

it("ignores late native pause outcomes and queued controls after Stop, retaining actual start custody", async () => {
  const account = await commands.selectCymaticsAccount(3); const catalogue = await new ArsisClient(account.id).catalogue(signal());
  const listening = new ListeningClient(account.id), before = await listening.refresh(); const nativeFetch = globalThis.fetch;
  let acknowledgementLost = false;
  globalThis.fetch = async (input, init) => {
    const response = await nativeFetch(input, init);
    if (String(input).endsWith("/started")) { acknowledgementLost = true; throw new Error("Injected lost real start acknowledgement"); }
    return response;
  };
  const originalSuspend = AudioContext.prototype.suspend; const releases: (() => void)[] = [];
  AudioContext.prototype.suspend = async function () {
    await originalSuspend.call(this); const index = releases.length;
    await new Promise<void>((done) => { releases.push(done); });
    if (index === 0) throw new Error("Injected late native pause failure");
  };
  try {
    render(<TonePlayer account={account.id} protocol={catalogue.protocols[0]} m={m} />);
    await page.getByLabelText(m.minutes, { exact: true }).fill("1"); await button(m.play).click(); await expect.element(button(m.pause)).toBeEnabled();
    await expect.poll(() => acknowledgementLost, { timeout: 5000 }).toBe(true);
    expect((await listening.refresh()).usage.used).toBe(before.usage.used + 1);
    const pause = screen.getByRole("button", { name: m.pause }), stop = screen.getByRole("button", { name: m.stop }), seek = screen.getByLabelText(m.seek);
    act(() => { fireEvent.click(pause); fireEvent.click(pause); });
    // A second pause while the first is still suspending joins it rather than suspending again.
    await expect.poll(() => releases.length, { timeout: 5000 }).toBe(1);
    act(() => { fireEvent.click(stop); fireEvent.click(pause); fireEvent.change(seek, { target: { value: "1000" } }); });
    for (const release of releases) release();
    await expect.element(page.getByText(m.stopped, { exact: true })).toBeVisible();
    expect(screen.queryByText(m.playbackFailed)).toBeNull(); expect(screen.queryByText(m.paused)).toBeNull();
  } finally { AudioContext.prototype.suspend = originalSuspend; globalThis.fetch = nativeFetch; for (const release of releases) release(); }
});
