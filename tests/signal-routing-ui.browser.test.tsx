// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real account-owned Studio map and transport journeys
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { TimelinePreview } from "../src/components/studio/TimelinePreview";
import { studioProjects } from "../src/lib/studio-projects";
import { ListeningClient } from "../src/lib/listening-client";
import { parseStudioTimeline } from "../src/lib/studio-timeline";
import fixture from "./fixtures/studio-timeline.json";

afterEach(cleanup);

it("inspects a real saved revision, preserves admission across view changes and refuses unsafe mono without stopping", async () => {
  const account = await commands.selectCymaticsAccount(2), listening = new ListeningClient(account.id);
  const before = (await listening.refresh()).usage.used;
  const content = parseStudioTimeline({ ...fixture, markers: [], scenes: [{ ...fixture.scenes[0], duration_frames: 5_292_000 }] });
  const revision = await studioProjects.save(content, crypto.randomUUID(), null, new AbortController().signal);
  const view = render(<TimelinePreview owner={account.id} revision={revision} draft={content} selectedFrame={44100}/>);
  try {
    await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
    await expect.element(page.getByRole("region", { name: "Signal visuals" })).toHaveTextContent("Start audio");
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("No active native graph");
    expect((await listening.refresh()).usage.used).toBe(before);
    await page.getByRole("button", { name: `Play saved timeline r${revision.revision}`, exact: true }).click();
    await expect.element(page.getByRole("table", { name: "Native signal relations" })).toBeVisible();
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("Observed epoch 1");
    await expect.poll(() => Number(view.getByLabelText("Left channel RMS").textContent)).toBeGreaterThan(0.005);
    await page.getByRole("button", { name: "Hide signal visuals", exact: true }).click();
    await expect.poll(async () => (await listening.refresh()).usage.used).toBe(before + 1);
    await page.getByRole("button", { name: "Parameters", exact: true }).click();
    await expect.element(page.getByRole("table", { name: "Requested and current parameters" })).toHaveTextContent("Left carrier");
    await expect.element(page.getByRole("table", { name: "Requested and current parameters" })).toHaveTextContent("Current emitted phase is not reported");
    await page.getByRole("button", { name: "Structure", exact: true }).click();
    await expect.element(page.getByRole("region", { name: "Structure map" })).toHaveTextContent(revision.sha256);
    await expect.element(page.getByRole("table", { name: "Project scene and source relationships" })).toHaveTextContent("/tonal-worklet.js");
    await page.getByRole("button", { name: "Signal", exact: true }).click();
    await page.getByLabelText("Requested preview mode", { exact: true }).selectOptions("mono-dual");
    await page.getByRole("button", { name: "Apply preview route", exact: true }).click();
    await expect.element(page.getByText(/Last preview route refusal:/)).toHaveTextContent("forbidden");
    await expect.element(page.getByRole("region", { name: "Signal map", exact: true })).toHaveTextContent("Requested route: stereo-identity");
    await expect.element(page.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("Playing saved revision");
    await page.getByRole("button", { name: "Pause timeline", exact: true }).click();
    await page.getByRole("button", { name: "Seek to inspected frame", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("Observed epoch 2 · paused");
    await expect.element(page.getByRole("status", { name: "Timeline transport" })).toHaveTextContent("frame 44100");
    await page.getByRole("button", { name: "Hide signal inspector", exact: true }).click();
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("Observed epoch 2 · paused");
    expect((await listening.refresh()).usage.used).toBe(before + 1);
    await page.getByRole("button", { name: "Resume timeline", exact: true }).click();
    await page.getByRole("button", { name: "Stop timeline", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("No active native graph");
  } finally { view.unmount(); }
});

it("applies both mono and stereo through the real noise player's normal route command", async () => {
  const account = await commands.selectCymaticsAccount(2);
  const content = parseStudioTimeline({ ...fixture, markers: [], scenes: [{ ...fixture.scenes[0], duration_frames: 5_292_000,
    body: { type: "noise", color: "pink", amplitude: 0.25 } }] });
  const revision = await studioProjects.save(content, crypto.randomUUID(), null, new AbortController().signal);
  const view = render(<TimelinePreview owner={account.id} revision={revision} selectedFrame={0}/>);
  try {
    await page.getByRole("button", { name: `Play saved timeline r${revision.revision}`, exact: true }).click();
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    await expect.element(page.getByRole("region", { name: "Signal map", exact: true })).toHaveTextContent("stereo-identity");
    await page.getByLabelText("Requested preview mode", { exact: true }).selectOptions("mono-dual");
    await page.getByRole("button", { name: "Apply preview route", exact: true }).click();
    await expect.element(page.getByRole("region", { name: "Signal map", exact: true })).toHaveTextContent("Requested route: mono-dual");
    await expect.element(page.getByRole("region", { name: "Signal map", exact: true })).toHaveTextContent("[[0.5,0.5],[0.5,0.5]]");
    await page.getByRole("button", { name: "Parameters", exact: true }).click();
    await expect.element(page.getByRole("table", { name: "Requested and current parameters" })).toHaveTextContent("Noise colour");
    await expect.element(page.getByRole("table", { name: "Requested and current parameters" })).toHaveTextContent("pink");
    await page.getByLabelText("Requested preview mode", { exact: true }).selectOptions("stereo-identity");
    await page.getByRole("button", { name: "Apply preview route", exact: true }).click();
    await page.getByRole("button", { name: "Signal", exact: true }).click();
    await expect.element(page.getByRole("region", { name: "Signal map", exact: true })).toHaveTextContent("[[1,0],[0,1]]");
    await page.getByLabelText("Requested preview pan", { exact: true }).fill("");
    await page.getByRole("button", { name: "Apply preview route", exact: true }).click();
    await expect.element(page.getByText(/Last preview route refusal:/)).toHaveTextContent("pan NaN outside");
    await expect.element(page.getByRole("region", { name: "Signal map", exact: true })).toHaveTextContent("[[1,0],[0,1]]");
    await page.getByLabelText("Requested preview pan", { exact: true }).fill("0.5");
    await page.getByRole("button", { name: "Apply preview route", exact: true }).click();
    await expect.element(page.getByRole("region", { name: "Signal map", exact: true })).toHaveTextContent("pan 0.5");
  } finally { view.unmount(); }
});

it.each([
  { type: "isochronic" as const, carrier_hz: 220, pulse_hz: 4, duty_cycle: 0.4, amplitude: 0.25 },
  { type: "solfeggio" as const, frequency_hz: 528, amplitude: 0.25 },
])("reads the real saved $type source factory and its actual automation parent", async body => {
  const account = await commands.selectCymaticsAccount(0);
  const content = parseStudioTimeline({ ...fixture, markers: [], scenes: [{ ...fixture.scenes[0], duration_frames: 5_292_000, body }] });
  const revision = await studioProjects.save(content, crypto.randomUUID(), null, new AbortController().signal);
  const view = render(<TimelinePreview owner={account.id} revision={revision} selectedFrame={0}/>);
  try {
    await page.getByRole("button", { name: `Play saved timeline r${revision.revision}`, exact: true }).click();
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    await page.getByRole("button", { name: "Parameters", exact: true }).click();
    const table = page.getByRole("table", { name: "Requested and current parameters" });
    await expect.element(table).toHaveTextContent("/tonal-worklet.js");
    await expect.element(table).toHaveTextContent("volume automation");
    await expect.element(table).toHaveTextContent(body.type === "isochronic" ? "Duty" : "Left frequency");
    await expect.element(table).toHaveTextContent(body.type === "isochronic" ? "0.4" : "528");
  } finally { view.unmount(); }
});

it("distinguishes real project scopes and frozen revisions, then clears the former account player", async () => {
  const account = await commands.selectCymaticsAccount(3);
  const content = parseStudioTimeline({ ...fixture, markers: [], scenes: [{ ...fixture.scenes[0], duration_frames: 5_292_000 }] });
  const first = await studioProjects.save(content, crypto.randomUUID(), null, new AbortController().signal);
  const foreign = await studioProjects.save(content, crypto.randomUUID(), null, new AbortController().signal);
  const latest = await studioProjects.save({ ...content, title: "Later saved title" }, crypto.randomUUID(), first, new AbortController().signal);
  const view = render(<TimelinePreview owner={account.id} revision={first} draft={content} selectedFrame={0}/>);
  try {
    await page.getByRole("button", { name: "Play saved timeline r1", exact: true }).click();
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    await page.getByRole("button", { name: "Structure", exact: true }).click();
    view.rerender(<TimelinePreview owner={account.id} revision={latest} draft={content} selectedFrame={0}/>);
    await expect.element(page.getByRole("region", { name: "Structure map" })).toHaveTextContent("stored revision differs from the frozen playing revision");
    view.rerender(<TimelinePreview owner={account.id} revision={foreign} draft={content} selectedFrame={0}/>);
    await expect.element(page.getByRole("region", { name: "Structure map" })).toHaveTextContent("different project scopes");
    await page.getByRole("button", { name: "Parameters", exact: true }).click();
    await expect.element(page.getByRole("table", { name: "Requested and current parameters" })).toHaveTextContent("No native source on this graph page");
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("playing revision 1");
    const replacement = await commands.selectCymaticsAccount(1);
    view.rerender(<TimelinePreview owner={replacement.id} revision={null} draft={content} selectedFrame={0}/>);
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal inspection status" })).toHaveTextContent("No active native graph");
    await page.getByRole("button", { name: "Structure", exact: true }).click();
    await expect.element(page.getByRole("region", { name: "Structure map" })).not.toHaveTextContent(first.sha256);
    await expect.element(page.getByRole("button", { name: "Apply preview route", exact: true })).toBeDisabled();
  } finally { view.unmount(); }
});
