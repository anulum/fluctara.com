// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual shared transport observation without a second player
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { AudioPlayer } from "../src/components/AudioPlayer";
import { TimelinePreview } from "../src/components/studio/TimelinePreview";
import { studioProjects } from "../src/lib/studio-projects";
import { ListeningClient } from "../src/lib/listening-client";
import { localTone } from "./cymatics-browser";
import fixture from "./fixtures/studio-timeline.json";
import { parseStudioTimeline } from "../src/lib/studio-timeline";

afterEach(cleanup);

/** Activate an icon-only transport through its real focused keyboard control. */
async function transportKey(label: "Play" | "Pause" | "Stop"): Promise<void> {
  const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!button) throw new Error(`Missing ${label} transport control`);
  button.focus();
  await commands.signalKey("Enter");
}

it("observes actual media pause, seek, completion, replacement and Stop through the existing player", async () => {
  const url = URL.createObjectURL(localTone(440));
  const replacement = URL.createObjectURL(localTone(880));
  let observed: AnalyserNode | null = null;
  const view = render(<AudioPlayer src={url} showWaveform={false} showSignalVisuals
    renderAnalysis={node => { observed = node; return null; }} />);
  try {
    await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Start audio");
    const audio = document.querySelector("audio")!;
    expect(audio.paused).toBe(true); expect(document.querySelectorAll("audio")).toHaveLength(1);
    await transportKey("Play");
    await expect.poll(() => {
      const measured = document.querySelector('[aria-label="Left channel RMS"]');
      if (!measured) throw new Error(JSON.stringify({ paused: audio.paused, ended: audio.ended,
        time: audio.currentTime, loaded: audio.readyState, context: observed?.context.state,
        buttons: Array.from(document.querySelectorAll('button'), node => ({ label: node.getAttribute('aria-label') ?? node.textContent, disabled: node.disabled })),
        statuses: Array.from(document.querySelectorAll('[role="status"], [role="alert"]'), node => node.textContent) }));
      return Number(measured.textContent);
    }).toBeGreaterThan(0.01);
    await transportKey("Pause");
    await page.getByRole("button", { name: "Static snapshot", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Paused audio snapshot");
    const before = document.querySelector('[aria-label="Signal measurements"]')!.textContent;
    await page.getByLabelText("Seek", { exact: true }).click();
    await commands.signalKey("ArrowRight");
    await page.getByRole("button", { name: "Static snapshot", exact: true }).click();
    expect(document.querySelector('[aria-label="Signal measurements"]')!.textContent).not.toBe(before);
    await page.getByRole("button", { name: "Resume visuals", exact: true }).click();
    await transportKey("Play");
    await page.getByLabelText("Seek", { exact: true }).click();
    await commands.signalKey("End");
    await expect.poll(() => audio.ended).toBe(true);
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Start audio");
    view.rerender(<AudioPlayer src={replacement} showWaveform={false} showSignalVisuals />);
    expect(document.querySelector("audio")).not.toBe(audio);
    expect(document.querySelector('[aria-label="Signal measurements"]')).toBeNull();
    await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
    await transportKey("Play");
    await expect.poll(() => Number(document.querySelector('[aria-label="Left channel RMS"]')?.textContent)).toBeGreaterThan(0.01);
    await transportKey("Stop");
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Start audio");
    await page.getByRole("button", { name: "Static snapshot", exact: true }).click();
    expect(document.querySelector('[aria-label="Signal measurements"]')).toBeNull();
    expect(document.querySelector("audio")!.paused).toBe(true);
  } finally { view.unmount(); URL.revokeObjectURL(url); URL.revokeObjectURL(replacement); }
});

it("observes a real committed timeline while retaining one listening start across pause and seek", async () => {
  const account = await commands.selectCymaticsAccount(2), listening = new ListeningClient(account.id);
  const before = (await listening.refresh()).usage.used;
  const content = parseStudioTimeline({ ...fixture, markers: [], scenes: [{ ...fixture.scenes[0], duration_frames: 5_292_000 }] });
  const revision = await studioProjects.save(content, crypto.randomUUID(), null, new AbortController().signal);
  const view = render(<TimelinePreview owner={account.id} revision={revision} selectedFrame={44100} />);
  try {
    await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Start audio");
    await page.getByRole("button", { name: `Play saved timeline r${revision.revision}`, exact: true }).click();
    await expect.poll(() => Number(document.querySelector('[aria-label="Left channel RMS"]')?.textContent)).toBeGreaterThan(0.01);
    await expect.poll(async () => (await listening.refresh()).usage.used).toBe(before + 1);
    await page.getByRole("button", { name: "Pause timeline", exact: true }).click();
    await page.getByRole("button", { name: "Seek to inspected frame", exact: true }).click();
    await page.getByRole("button", { name: "Static snapshot", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Paused audio snapshot");
    await expect.element(page.getByText(/frame 44100 · epoch/)).toBeVisible();
    await page.getByRole("button", { name: "Resume timeline", exact: true }).click();
    await page.getByRole("button", { name: "Resume visuals", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Observing actual audio");
    expect((await listening.refresh()).usage.used).toBe(before + 1);
    await page.getByRole("button", { name: "Stop timeline", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Start audio");
    await page.getByRole("button", { name: "Static snapshot", exact: true }).click();
    expect(document.querySelector('[aria-label="Signal measurements"]')).toBeNull();
  } finally { view.unmount(); }
});
