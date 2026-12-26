// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual shared transport waveform and source lifetime
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { localTone } from "../../tests/cymatics-browser";
import { AudioPlayer, type PreparedAudio } from "./AudioPlayer";
import { useLayoutEffect, useState } from "react";
import { cymaticsMessages } from "@/lib/cymatics/messages";
import { api, streamSrc } from "@/lib/api";
import { ListeningClient } from "@/lib/listening-client";

afterEach(async () => { cleanup(); await commands.failCymaticsCancellation(false); await commands.releaseCymaticsResponse(); });

/** The fifth account has a Free allowance. Paid starts never increment this counter. */
async function freeListeningLedger() {
  const account = await commands.selectCymaticsAccount(4);
  const listening = new ListeningClient(account.id);
  const { policy, usage } = await listening.refresh();
  expect(policy.tier).toBe("FREE");
  return { listening, before: usage.used };
}

it("disposes a genuinely prepared stream even when a transport fault prevents its unstarted cancellation", async () => {
  const { listening, before } = await freeListeningLedger();
  const { protocols } = await api.protocols();
  const token = await api.getStreamToken(protocols[0].id, 3);
  const src = streamSrc(token.url);
  let admitted: PreparedAudio | null = null;
  const events: string[] = [];
  await commands.holdCymaticsResponse("stream");
  const view = render(<AudioPlayer src={src} prepareSource={async (intent) => {
    const prepared = await listening.stream(intent, src);
    admitted = prepared;
    return { ...prepared, cancel: async () => {
      try { await prepared.cancel(); events.push("cancelled"); }
      catch (error) { events.push("unavailable"); throw error; }
    } };
  }} />);
  try {
    await page.getByRole("button", { name: "Play", exact: true }).click();
    expect(await commands.waitCymaticsResponse()).toBe(206);
    const audio = document.querySelector("audio")!;
    expect(audio.currentTime).toBe(0);
    await commands.failCymaticsCancellation(true);
    view.unmount();
    await expect.poll(() => events).toEqual(["unavailable"]);
    expect(audio.paused).toBe(true);
    expect(document.querySelector("audio")).toBeNull();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  } finally {
    view.unmount(); await commands.failCymaticsCancellation(false);
    await commands.releaseCymaticsResponse();
    if (admitted) await (admitted as PreparedAudio).cancel();
  }
  expect((await listening.refresh()).usage.used).toBe(before);
});

it("refuses an actual new autoplay source when the parent has disabled playback", async () => {
  const url = URL.createObjectURL(localTone(440));
  const view = render(<AudioPlayer src={url} autoPlay playbackAllowed={false} />);
  try {
    await expect.element(page.getByRole("button", { name: "Play", exact: true })).toBeDisabled();
    const audio = document.querySelector("audio")!;
    expect(audio.paused).toBe(true);
    expect(audio.currentTime).toBe(0);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  } finally { view.unmount(); URL.revokeObjectURL(url); }
});

it("discards a completed native play promise when policy revocation precedes its continuation", async () => {
  const url = URL.createObjectURL(localTone(440));
  const view = render(<AudioPlayer src={url} />);
  const audio = document.querySelector("audio")!;
  let revoked = false;
  audio.addEventListener("playing", () => queueMicrotask(() => {
    view.rerender(<AudioPlayer src={url} playbackAllowed={false} />);
    revoked = true;
  }), { once: true });
  try {
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => revoked).toBe(true);
    await expect.poll(() => audio.paused).toBe(true);
    await expect.element(page.getByRole("button", { name: "Play", exact: true })).toBeDisabled();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  } finally { view.unmount(); URL.revokeObjectURL(url); }
});

it.each(["disable", "remove"] as const)("honours %s from its public analyser consumer while the actual graph is starting", async (transition) => {
  const url = URL.createObjectURL(localTone(440));
  function AnalysisPolicy({ analyser, block }: { analyser: AnalyserNode | null; block: () => void }) {
    useLayoutEffect(() => { if (analyser) block(); }, [analyser, block]);
    return null;
  }
  function PolicyOwner() {
    const [blocked, setBlocked] = useState(false);
    return <AudioPlayer src={blocked && transition === "remove" ? null : url} playbackAllowed={!blocked}
      renderAnalysis={(analyser) => <AnalysisPolicy analyser={analyser} block={() => setBlocked(true)} />} />;
  }
  const view = render(<PolicyOwner />);
  try {
    const audio = document.querySelector("audio")!;
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => audio.paused).toBe(true);
    expect(audio.currentTime).toBe(0);
    expect(document.querySelector('[role="alert"]')).toBeNull();
    if (transition === "disable") await expect.element(page.getByRole("button", { name: "Play", exact: true })).toBeDisabled();
    else expect(document.querySelector("audio")).toBeNull();
  } finally { view.unmount(); URL.revokeObjectURL(url); }
});

it("uses the actual prepared stream and listening ledger; pause resumes one start and Stop requires a new intent", async () => {
  const { listening, before } = await freeListeningLedger();
  const { protocols } = await api.protocols();
  const token = await api.getStreamToken(protocols[0].id, 3);
  const src = streamSrc(token.url);
  const view = render(<AudioPlayer src={src} prepareSource={(intent) => listening.stream(intent, src)} />);
  try {
    await page.getByRole("button", { name: "Play", exact: true }).click();
    const audio = document.querySelector("audio")!;
    await expect.poll(() => audio.currentTime).toBeGreaterThan(0);
    await expect.poll(async () => (await listening.refresh()).usage.used).toBe(before + 1);
    const activeSrc = audio.src;
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    expect(audio.paused).toBe(true);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => audio.paused).toBe(false);
    expect(audio.src).toBe(activeSrc);
    expect((await listening.refresh()).usage.used).toBe(before + 1);
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    expect(audio.paused).toBe(true);
    expect(audio.hasAttribute("src")).toBe(false);
    expect((await listening.refresh()).usage.used).toBe(before + 1);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => audio.currentTime).toBeGreaterThan(0);
    expect(audio.src).not.toBe(activeSrc);
    await expect.poll(async () => (await listening.refresh()).usage.used).toBe(before + 2);
  } finally { view.unmount(); }
});

it.each(["stop", "replacement", "unmount"] as const)("cancels an actual unstarted stream admission after %s during preparation", async (transition) => {
  const { listening, before } = await freeListeningLedger();
  const { protocols } = await api.protocols();
  const token = await api.getStreamToken(protocols[0].id, 3);
  const src = streamSrc(token.url);
  const replacement = URL.createObjectURL(localTone(880));
  const preparation: string[] = [];
  let admitted: PreparedAudio | null = null;
  const view = render(<AudioPlayer src={src} prepareSource={async (intent) => {
    const prepared = await listening.stream(intent, src);
    admitted = prepared;
    preparation.push("resolved");
    return { ...prepared, cancel: async () => {
      preparation.push("cancelling");
      try { await prepared.cancel(); }
      catch (error) {
        preparation.push(error instanceof Error ? error.message : "Cancellation failed");
        throw error;
      }
      preparation.push("cancelled");
    } };
  }} />);
  try {
    await commands.holdCymaticsResponse("activation");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    expect(await commands.waitCymaticsResponse()).toBe(200);
    const previous = document.querySelector("audio")!;
    await expect.element(page.getByRole("button", { name: "Play", exact: true })).toBeDisabled();
    if (transition === "stop") await page.getByRole("button", { name: "Stop", exact: true }).click();
    else if (transition === "replacement") view.rerender(<AudioPlayer src={replacement} />);
    else view.unmount();
    expect(await commands.releaseCymaticsResponse()).toEqual({ status: 200, delivered: true });
    await expect.poll(() => preparation, { timeout: 5000 }).toEqual(["resolved", "cancelling", "cancelled"]);
    await expect.poll(async () => (await listening.refresh()).usage.used, { timeout: 5000 }).toBe(before);
    expect(previous.paused).toBe(true);
    expect(previous.currentTime).toBe(0);
    expect(document.querySelector('[role="alert"]')).toBeNull();
    if (transition === "replacement") expect(document.querySelector("audio")!.paused).toBe(true);
  } finally {
    view.unmount(); URL.revokeObjectURL(replacement);
    await commands.releaseCymaticsResponse();
    if (admitted) await (admitted as PreparedAudio).cancel();
  }
});

it("finishes actual short audio once and announces natural completion", async () => {
  const url = URL.createObjectURL(localTone(440, 0.3));
  const ended: number[] = [];
  const times: number[] = [];
  const view = render(<AudioPlayer src={url} onEnded={() => ended.push(performance.now())} onTimeUpdate={(time) => times.push(time)} />);
  try {
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.element(page.getByRole("status")).toHaveTextContent("Playback complete");
    const audio = document.querySelector("audio")!;
    expect(audio.ended).toBe(true);
    expect(audio.paused).toBe(true);
    expect(audio.currentTime).toBeCloseTo(0.3, 2);
    expect(ended).toHaveLength(1);
    expect(times.some((time) => time > 0)).toBe(true);
    await expect.element(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
  } finally {
    view.unmount(); URL.revokeObjectURL(url);
  }
});

it("starts a newly accepted source through autoplay and keeps explicit pause and stop effective", async () => {
  const url = URL.createObjectURL(localTone(440));
  function AcceptedPlayback() {
    const [accepted, setAccepted] = useState(false);
    return <><button onClick={() => setAccepted(true)}>Accept prepared playback</button>{accepted && <AudioPlayer src={url} autoPlay />}</>;
  }
  const view = render(<AcceptedPlayback />);
  try {
    expect(document.querySelector("audio")).toBeNull();
    await page.getByRole("button", { name: "Accept prepared playback" }).click();
    const audio = document.querySelector("audio")!;
    await expect.poll(() => audio.currentTime).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect.element(page.getByRole("status")).toHaveTextContent("Playback paused");
    expect(audio.paused).toBe(true);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.element(page.getByRole("status")).toHaveTextContent("Playback started");
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await expect.element(page.getByRole("status")).toHaveTextContent("Playback stopped");
    expect(audio.paused).toBe(true);
    expect(audio.currentTime).toBe(0);
    view.rerender(<AcceptedPlayback />);
    expect(document.querySelector("audio")).toBe(audio);
    expect(audio.paused).toBe(true);
  } finally {
    view.unmount(); URL.revokeObjectURL(url);
  }
});

it.each(["en", "sk"] as const)("reports a localised authored refusal for an actual unsupported file and recovers on a valid replacement (%s)", async (locale) => {
  const labels = cymaticsMessages(locale);
  const urls = [
    URL.createObjectURL(new File(["invalid media"], "unsupported.wav", { type: "audio/wav" })),
    URL.createObjectURL(localTone(880)),
  ];
  const view = render(<AudioPlayer src={urls[0]} labels={labels} />);
  try {
    await page.getByRole("button", { name: labels.play, exact: true }).click();
    await expect.element(page.getByRole("alert")).toHaveTextContent(labels.playFailure);
    await expect.element(page.getByRole("status")).toHaveTextContent(labels.playFailure);
    expect(document.querySelector("audio")!.paused).toBe(true);
    await expect.element(page.getByRole("button", { name: labels.play, exact: true })).toBeEnabled();
    view.rerender(<AudioPlayer src={urls[1]} labels={labels} />);
    expect(document.querySelector('[role="alert"]')).toBeNull();
    await page.getByRole("button", { name: labels.play, exact: true }).click();
    await expect.poll(() => document.querySelector("audio")!.currentTime).toBeGreaterThan(0);
    await expect.element(page.getByRole("status")).toHaveTextContent(labels.started);
  } finally {
    view.unmount(); urls.forEach((url) => URL.revokeObjectURL(url));
  }
});

it("draws actual shared playback, honours native controls, stops and replaces its source without restarting", async () => {
  const urls = [440, 880].map((frequency) => URL.createObjectURL(localTone(frequency)));
  const events: string[] = [];
  const view = render(<AudioPlayer src={urls[0]} onStop={() => events.push("stop")} />);
  try {
    await page.getByRole("button", { name: "Play", exact: true }).click();
    const previous = document.querySelector("audio")!;
    await expect.poll(() => previous.currentTime).toBeGreaterThan(0);
    const canvas = document.querySelector("canvas")!;
    await expect.poll(() => {
      const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      return pixels.some((value, index) => index % 4 === 3 && value !== 0 && Math.abs(Math.floor(index / 4 / canvas.width) - canvas.height / 2) > 3);
    }).toBe(true);
    (page.getByRole("slider", { name: "Volume", exact: true }).element() as HTMLInputElement).focus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(page.getByRole("slider", { name: "Volume", exact: true })).toHaveValue("0.79");
    (page.getByRole("slider", { name: "Balance", exact: true }).element() as HTMLInputElement).focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(page.getByRole("slider", { name: "Balance", exact: true })).toHaveValue("0.01");
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    (page.getByRole("slider", { name: "Seek", exact: true }).element() as HTMLInputElement).focus();
    await userEvent.keyboard("{Home}{ArrowRight}");
    await expect.poll(() => previous.currentTime).toBeCloseTo(0.1, 2);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    expect(previous.paused).toBe(true); expect(previous.currentTime).toBe(0);
    expect(events).toEqual(["stop"]);
    await expect.element(page.getByRole("status")).toHaveTextContent("Playback stopped");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => previous.currentTime).toBeGreaterThan(0);
    view.rerender(<AudioPlayer src={urls[1]} playbackAllowed={false} showWaveform={false} />);
    expect(previous.paused).toBe(true);
    expect(document.querySelector("audio")).not.toBe(previous);
    await expect.element(page.getByRole("button", { name: "Play", exact: true })).toBeDisabled();
    expect(document.querySelector("canvas")).toBeNull();
    view.rerender(<AudioPlayer src={urls[1]} />);
    await expect.element(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
    const next = document.querySelector("audio")!;
    expect(next.paused).toBe(true);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => next.currentTime).toBeGreaterThan(0);
    view.rerender(<AudioPlayer src={null} />);
    expect(next.paused).toBe(true);
    expect(document.querySelector("audio")).toBeNull();
  } finally {
    view.unmount(); urls.forEach((url) => URL.revokeObjectURL(url));
  }
});
