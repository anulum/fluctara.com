// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual shared-player follow, consent and fault browser behaviour
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { cymaticsApi } from "@/lib/cymatics/client";
import { defaultControls, defaultStudy, type ImageOutput } from "@/lib/cymatics/contracts";
import { cymaticsMessages } from "@/lib/cymatics/messages";
import { localTone } from "../../../tests/cymatics-browser";
import { bindSharedAudioSlot, clearSharedAudioSlot } from "@/lib/shared-audio-player";
import { AudioPlayer } from "../AudioPlayer";
import { AudioFollow } from "./AudioFollow";
import { StrictMode } from "react";

const m = cymaticsMessages("en");
const base = { ...defaultControls(), width: 32, height: 16, study: defaultStudy("spectrum") };
const received: ImageOutput[] = [];
const receive = (output: ImageOutput) => { received.push(output); };
const consent = () => page.getByRole("checkbox", { name: m.consent });
const audio = () => document.querySelector("audio")!;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

beforeEach(async () => { await commands.selectCymaticsAccount(0); received.length = 0; });
afterEach(async () => {
  cleanup(); vi.restoreAllMocks(); await commands.releaseCymaticsResponse(); await commands.failCymaticsSpectrum(false);
  delete document.documentElement.dataset.reduceMotion;
});

it("keeps native media playback without a player graph separate from PCM observation", async () => {
  render(<AudioFollow base={base} m={m} receive={receive} disabled={false} />);
  await page.getByLabelText(m.audioFile).upload(localTone(440));
  await consent().click();
  const requests = vi.spyOn(globalThis, "fetch");
  await audio().play();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);
  await expect.element(page.getByText(m.noAnalyser, { exact: true })).toBeVisible();
  expect(received).toHaveLength(0);
  expect(requests).not.toHaveBeenCalled();
  await page.getByRole("button", { name: m.stop, exact: true }).click();
  await expect.element(consent()).not.toBeChecked();
  await expect.element(page.getByText(m.noAnalyser, { exact: true })).not.toBeInTheDocument();
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);
  await consent().click();
  await expect.poll(() => received.length).toBeGreaterThan(0);
});

it("refuses observation when app motion policy changes during the native consent event", async () => {
  const calls = vi.spyOn(globalThis, "fetch");
  render(<div onChange={(event) => {
    if (event.target instanceof HTMLInputElement && event.target.type === "checkbox" && event.target.checked) document.documentElement.dataset.reduceMotion = "true";
  }}><AudioFollow base={base} m={m} receive={receive} disabled={false} /></div>);
  await page.getByLabelText(m.audioFile).upload(localTone(440));
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);
  await consent().click();
  await expect.poll(() => audio().paused).toBe(true);
  await expect.element(consent()).not.toBeChecked();
  await expect.element(page.getByText(m.blocked, { exact: true })).toBeVisible();
  expect(calls).not.toHaveBeenCalled();
  expect(received).toHaveLength(0);
});

it.each([
  ["spectrum", "stop"], ["images", "stop"],
  ["spectrum", "replacement"], ["images", "replacement"],
  ["spectrum", "motion"], ["images", "motion"],
] as const)("discards an unchanged actual %s response after %s and requires deliberate restart", async (stage, transition) => {
  render(<AudioFollow base={base} m={m} receive={receive} disabled={false} />);
  await page.getByLabelText(m.audioFile).upload(localTone(440));
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);
  await commands.holdCymaticsResponse(stage);
  await consent().click();
  expect(await commands.waitCymaticsResponse()).toBe(200);
  expect(received).toHaveLength(0);
  const previous = audio();
  if (transition === "stop") await page.getByRole("button", { name: m.stop, exact: true }).click();
  else if (transition === "replacement") await page.getByLabelText(m.audioFile).upload(localTone(880));
  else await act(async () => { document.documentElement.dataset.reduceMotion = "true"; });
  await expect.poll(() => previous.paused).toBe(true);
  await expect.element(consent()).not.toBeChecked();
  expect((await commands.releaseCymaticsResponse())?.status).toBe(200);
  if (transition === "motion") await act(async () => { delete document.documentElement.dataset.reduceMotion; });
  await expect.element(page.getByRole("button", { name: m.play, exact: true })).toBeEnabled();
  await wait(1100);
  expect(audio().paused).toBe(true);
  expect(received).toHaveLength(0);
  expect(document.querySelector('[role="alert"]')).toBeNull();
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);
  await consent().click();
  await expect.poll(() => received.length).toBeGreaterThan(0);
});

it("survives StrictMode effect replay and requires selection, actual Play and explicit PCM consent before repeated observations", async () => {
  const calls = vi.spyOn(globalThis, "fetch");
  const sent: string[] = [];
  const send = WebSocket.prototype.send;
  vi.spyOn(WebSocket.prototype, "send").mockImplementation(function (this: WebSocket, data) {
    sent.push(String(data));
    return send.call(this, data);
  });
  render(<StrictMode><AudioFollow base={base} m={m} receive={receive} disabled={false} /></StrictMode>);
  await page.getByLabelText(m.audioFile).upload(localTone(440));
  await expect.element(consent()).not.toBeChecked();
  expect(audio().paused).toBe(true);
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);
  expect(calls).not.toHaveBeenCalled();
  await consent().click();
  await expect.poll(() => received.length).toBeGreaterThanOrEqual(2);
  const spectrumCalls = calls.mock.calls.filter(([path]) => path === "/api/v1/cymatics/spectrum");
  const spectrumSockets: { signal: number[]; sample_rate: number }[] = [];
  for (const body of sent) {
    const row = JSON.parse(body) as { action?: string; signal?: number[]; sample_rate?: number };
    if (row.action === "spectrum" && row.signal && row.sample_rate) {
      spectrumSockets.push({ signal: row.signal, sample_rate: row.sample_rate });
    }
  }
  expect(spectrumCalls.length + spectrumSockets.length).toBeGreaterThanOrEqual(2);
  const observed = spectrumSockets[0] ?? JSON.parse(String(spectrumCalls[0][1]?.body)) as { signal: number[]; sample_rate: number };
  expect(observed.signal).toHaveLength(2048);
  expect(observed.signal.some((value) => value !== 0)).toBe(true);
  expect(received[0].controls.study).toMatchObject({ kind: "spectrum", signal: observed.signal, sample_rate: observed.sample_rate });
  await consent().click();
  await expect.element(consent()).not.toBeChecked();
  const count = received.length;
  await wait(1100);
  expect(received).toHaveLength(count);
  await page.getByRole("button", { name: m.pause, exact: true }).click();
  expect(audio().paused).toBe(true);
});

it("pauses replaced source and disabled transport; new audio needs deliberate new Play and follow", async () => {
  const view = render(<AudioFollow base={base} m={m} receive={receive} disabled={false} />);
  await page.getByLabelText(m.audioFile).upload(localTone(440));
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);
  await consent().click(); await expect.poll(() => received.length).toBeGreaterThan(0);
  const previous = audio();
  await page.getByLabelText(m.audioFile).upload(localTone(880));
  expect(previous.paused).toBe(true);
  expect(audio()).not.toBe(previous);
  await expect.element(consent()).not.toBeChecked();
  expect(audio().paused).toBe(true);
  const count = received.length;
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);
  await consent().click(); await expect.poll(() => received.length).toBeGreaterThan(count);
  const frame = received.at(-1)!.controls.study;
  expect(frame.kind).toBe("spectrum");
  if (frame.kind !== "spectrum") throw new Error("The actual followed study is not a spectrum");
  const peak = await cymaticsApi.peak(frame, new AbortController().signal);
  expect(Math.abs(peak! - 880)).toBeLessThanOrEqual(frame.sample_rate / frame.signal!.length);
  view.rerender(<AudioFollow base={base} m={m} receive={receive} disabled={true} />);
  await expect.poll(() => audio().paused).toBe(true);
  await expect.element(consent()).not.toBeChecked();
  await expect.element(page.getByRole("button", { name: m.play, exact: true })).toBeDisabled();
  const current = audio(); view.unmount(); expect(current.paused).toBe(true);
});

it("preserves a genuine silent null observation and rewinds on Stop without inventing a rendered image", async () => {
  render(<AudioFollow base={base} m={m} receive={receive} disabled={false} />);
  await page.getByLabelText(m.audioFile).upload(localTone(0));
  await consent().click();
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);
  await expect.element(page.getByText(m.silence, { exact: true })).toBeVisible();
  await wait(1100); expect(received).toHaveLength(0);
  await page.getByRole("button", { name: m.stop, exact: true }).click();
  await expect.element(consent()).not.toBeChecked();
  expect(audio().paused).toBe(true); expect(audio().currentTime).toBe(0);
});

it("names the plan when the server refuses the live image to an account without it", async () => {
  await commands.selectCymaticsAccount(2);
  render(<AudioFollow base={base} m={m} receive={receive} disabled={false} />);
  await page.getByLabelText(m.audioFile).upload(localTone(440));
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);
  await consent().click();
  await expect.element(page.getByRole("alert")).toHaveTextContent(m.planRequired);
  await expect.element(consent()).not.toBeChecked();
  expect(received).toHaveLength(0);
});

it("names the plan also when the refused image follows the audio of a session", async () => {
  await commands.selectCymaticsAccount(2);
  const src = URL.createObjectURL(localTone(440)), slot = "session-compiled";
  bindSharedAudioSlot(slot, { accountId: "listener", src, mediaTitle: "Evening session" });
  try {
    render(<><AudioPlayer sessionSlot={slot} src={src} labels={m} /><AudioFollow base={base} m={m} receive={receive} disabled={false} /></>);
    await page.getByRole("button", { name: m.play, exact: true }).click();
    const follow = page.getByRole("checkbox", { name: /Follow active session audio/ });
    await follow.click();
    await consent().click();
    await expect.element(page.getByRole("alert")).toHaveTextContent(m.planRequired);
    await expect.element(follow).not.toBeChecked();
    expect(received).toHaveLength(0);
    await follow.click();
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  } finally {
    cleanup();
    clearSharedAudioSlot(slot);
    URL.revokeObjectURL(src);
  }
});

it("revokes follow after an actual transport failure and clears the error on successful explicit retry", async () => {
  render(<AudioFollow base={base} m={m} receive={receive} disabled={false} />);
  await page.getByLabelText(m.audioFile).upload(localTone(440));
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);
  await commands.failCymaticsSpectrum(true); await consent().click();
  await expect.element(page.getByRole("alert")).toHaveTextContent(m.failed);
  await expect.element(consent()).not.toBeChecked();
  expect(received).toHaveLength(0);
  await commands.failCymaticsSpectrum(false); await consent().click();
  await expect.poll(() => received.length).toBeGreaterThan(0);
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await act(async () => { document.documentElement.dataset.reduceMotion = "true"; });
  await expect.poll(() => audio().paused).toBe(true);
  await expect.element(consent()).not.toBeChecked();
  await act(async () => { delete document.documentElement.dataset.reduceMotion; });
  await expect.element(page.getByRole("button", { name: m.play, exact: true })).toBeEnabled();
  expect(audio().paused).toBe(true);
});

it("absorbs transient mid-stream network hiccups without revoking user consent, and revokes on sustained outage", async () => {
  render(<AudioFollow base={base} m={m} receive={receive} disabled={false} />);
  await page.getByLabelText(m.audioFile).upload(localTone(440));
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => audio().currentTime).toBeGreaterThan(0);

  const localFieldBox = page.getByRole("checkbox", { name: m.liveFieldConsent });
  await localFieldBox.click();
  await expect.element(localFieldBox).toBeChecked();
  await expect.element(page.getByTestId("cymatics-quadrature-canvas")).toHaveAttribute(
    "data-backend",
    "webgl2",
  );

  // Establish confirmed follow first:
  await consent().click();
  await expect.poll(() => received.length).toBeGreaterThanOrEqual(1);
  const countBeforeHiccup = received.length;

  // Inject a transient mid-stream spectrum failure: consent MUST remain checked and retry automatically!
  await commands.failCymaticsSpectrum(true);
  await expect
    .element(page.getByText(m.retrying, { exact: true }))
    .toBeVisible();
  await expect.element(consent()).toBeChecked();
  await expect.element(localFieldBox).toBeChecked();

  // Heal the connection before exhausting retries: snapshot sync recovers cleanly!
  await commands.failCymaticsSpectrum(false);
  await expect.poll(() => received.length).toBeGreaterThan(countBeforeHiccup);
  await expect.element(page.getByText(m.retrying, { exact: true })).not.toBeInTheDocument();
  await expect.element(consent()).toBeChecked();

  // Sustained outage (3 consecutive failures) eventually revokes snapshot consent cleanly:
  await commands.failCymaticsSpectrum(true);
  await expect.element(page.getByRole("alert")).toHaveTextContent(m.failed);
  await expect.element(consent()).not.toBeChecked();
});
