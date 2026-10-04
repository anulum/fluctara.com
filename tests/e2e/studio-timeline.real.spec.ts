// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Production-built Studio timeline and real API acceptance
import { readFile, writeFile } from "node:fs/promises";
import { test as base, expect } from "@playwright/test";
import { openAudioStudio } from "./audio-runtime";

/** Keep production assets and worklets on their real origin, forwarding only real API calls. */
const test = base.extend({
  page: async ({ page }, providePage) => {
    await page.context().route("**/api/**", async route => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: `http://127.0.0.1:8767${url.pathname}${url.search}` });
      await route.fulfill({ response });
    });
    try { await providePage(page); }
    finally { await page.context().unrouteAll({ behavior: "wait" }); }
  },
});

test("real saved timeline create/play/pause/seek/reopen/export/import preserves revisions", async ({ page }, testInfo) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await openAudioStudio(page, "resources");
  await page.getByRole("button", { name: "Saved projects", exact: true }).click();
  await page.getByRole("button", { name: "New timeline", exact: true }).click();
  const editor = page.getByRole("region", { name: "Timeline editor" });
  await editor.getByLabel("Timeline title").fill("Frame composition");
  await editor.getByLabel("Duration (frames)").fill("441000");
  await editor.getByRole("button", { name: "Add volume point" }).click();
  await editor.getByLabel("Point 2 gain").fill("0.25");
  await editor.getByRole("button", { name: "Duplicate scene" }).click();
  await editor.getByLabel("Scene type").selectOption("isochronic");
  await editor.getByLabel("pulse hz").fill("1.6");
  await editor.getByRole("button", { name: "Move scene earlier" }).click();
  await editor.getByRole("button", { name: "Move scene later" }).click();
  await editor.getByRole("button", { name: "Add annotation at inspected frame" }).click();
  await editor.getByRole("button", { name: "Save timeline" }).click();
  await expect(editor.getByText(/Saved · revision/)).toBeVisible();
  expect(await page.evaluate(() => performance.getEntriesByType("resource").filter(entry => entry.name.includes("tonal-worklet")).length)).toBe(0);
  await editor.getByRole("button", { name: /Play saved timeline r/ }).click();
  const playback = editor.getByRole("region", { name: "Timeline playback" });
  await expect(playback.getByRole("status", { name: "Timeline transport" })).toContainText("Playing saved revision");
  const activeRevision = (await playback.getByRole("status", { name: "Timeline transport" }).innerText()).match(/revision (\d+)/)![1];
  await playback.getByRole("button", { name: "Pause timeline" }).click();
  await expect(playback.getByRole("status", { name: "Timeline transport" })).toContainText("paused");
  await editor.getByLabel("Inspect frame").fill("22050");
  await playback.getByRole("button", { name: "Seek to inspected frame" }).click();
  await expect(playback.getByRole("status", { name: "Timeline transport" })).toContainText("frame 22050");
  await playback.getByRole("button", { name: "Resume timeline" }).click();
  await expect(playback.getByRole("button", { name: "Pause timeline" })).toBeEnabled();
  await editor.getByLabel("Timeline title").fill("Changed while playing");
  await expect(editor.getByText(/Saved · revision/)).toBeVisible();
  await expect(playback.getByRole("status", { name: "Timeline transport" })).toContainText("revision " + activeRevision);
  await playback.getByRole("button", { name: "Stop timeline" }).click();
  await expect(playback.getByRole("status", { name: "Timeline transport" })).toHaveText("No timeline playing");
  expect(await page.evaluate(() => performance.getEntriesByType("resource").some(entry => entry.name.includes("ambient-worklet")))).toBe(false);
  await expect(editor.getByText("Unavailable — ambient qualification is still pending.")).toBeVisible();
  const exported = page.waitForEvent("download"); await editor.getByRole("button", { name: "Export project", exact: true }).click();
  const download = await exported, bytes = await readFile((await download.path())!);
  const portable = JSON.parse(bytes.toString()) as { schema_version: string; content_json: string; sha256: string };
  expect(portable.schema_version).toBe("fluctara.studio-export.v2");
  const content = JSON.parse(portable.content_json); expect(content.scenes).toHaveLength(2);
  expect(content.scenes[0].body.type).toBe("binaural"); expect(content.scenes[1].body.pulse_hz).toBe(1.6);
  await page.reload(); await page.getByRole("button", { name: "Saved projects", exact: true }).click();
  await page.getByRole("button", { name: /Changed while playing · revision/ }).click();
  await expect(editor.getByLabel("Timeline title")).toHaveValue("Changed while playing");
  await expect(playback.getByRole("status", { name: "Timeline transport" })).toHaveText("No timeline playing");
  await page.getByLabel("Import project").setInputFiles({ name: "timeline.json", mimeType: "application/json", buffer: bytes });
  await expect(editor.getByText("Saved · revision 1")).toBeVisible();
  const copied = page.waitForEvent("download"); await editor.getByRole("button", { name: "Export project", exact: true }).click();
  const copy = JSON.parse((await readFile((await (await copied).path())!)).toString()); expect(copy).toEqual(portable);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await page.screenshot({ path: testInfo.outputPath("timeline-320px-200percent.png"), fullPage: true });
  const overflow = await page.evaluate(() => Array.from(document.querySelectorAll("body *"))
    .filter(element => element.getBoundingClientRect().right > window.innerWidth + 1)
    .map(element => ({ tag: element.tagName, class: element.className, right: element.getBoundingClientRect().right })));
  await testInfo.attach("layout-overflow", { body: JSON.stringify(overflow), contentType: "application/json" });
  await writeFile(testInfo.outputPath("layout-overflow.json"), JSON.stringify(overflow, null, 2));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("real two-tab conflict retains the draft, legacy projects coexist and account changes dispose playback", async ({ page }) => {
  await page.addInitScript(() => {
    const original = AudioContext.prototype.close;
    AudioContext.prototype.close = function () {
      localStorage.setItem("studioClosedContexts", String(Number(localStorage.getItem("studioClosedContexts")) + 1));
      return original.call(this);
    };
  });
  await openAudioStudio(page, "resources");
  await page.getByRole("button", { name: "Saved projects", exact: true }).click();
  await page.getByRole("button", { name: "New timeline", exact: true }).click();
  const editor = page.getByRole("region", { name: "Timeline editor" });
  await editor.getByLabel("Timeline title").fill("Concurrent composition");
  await editor.getByRole("button", { name: "Save timeline" }).click();
  await expect(editor.getByText("Saved · revision 1")).toBeVisible();
  const other = await page.context().newPage();
  try {
    await other.goto("/studio");
    await other.getByRole("button", { name: "Saved projects", exact: true }).click();
    await other.getByRole("button", { name: "Concurrent composition · revision 1", exact: true }).click();
    const stale = other.getByRole("region", { name: "Timeline editor" });
    await editor.getByLabel("Timeline title").fill("First tab wins");
    await expect(editor.getByText("Saved · revision 2")).toBeVisible();
    await stale.getByLabel("Timeline title").fill("Retained conflict draft");
    await expect(stale.getByText("Conflict — reload or keep your draft")).toBeVisible();
    await expect(stale.getByLabel("Timeline title")).toHaveValue("Retained conflict draft");
    await expect(stale.getByRole("button", { name: "Play saved timeline r1" })).toBeEnabled();
    other.once("dialog", dialog => void dialog.accept());
    await stale.getByRole("button", { name: "Reload saved project" }).click();
    await expect(stale.getByLabel("Timeline title")).toHaveValue("First tab wins");
    await expect(stale.getByText("Saved · revision 2")).toBeVisible();

    await page.getByRole("button", { name: "New project", exact: true }).click();
    const legacy = page.getByRole("region", { name: "Project editor" });
    await legacy.getByLabel("Project title").fill("Legacy generator beside timeline");
    await legacy.getByRole("button", { name: "Save project", exact: true }).click();
    await expect(legacy.getByText("Saved · revision 1")).toBeVisible();
    await page.getByRole("button", { name: "First tab wins · revision 2", exact: true }).click();
    await expect(editor.getByText("Saved · revision 2")).toBeVisible();
    await editor.getByRole("button", { name: "Play saved timeline r2" }).click();
    await expect(editor.getByRole("region", { name: "Timeline playback" }).getByRole("status", { name: "Timeline transport" })).toContainText("Playing saved revision 2");
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(editor).not.toBeVisible();
    await expect.poll(() => page.evaluate(() => Number(localStorage.getItem("studioClosedContexts")))).toBeGreaterThan(0);
    await openAudioStudio(page, "other");
    await page.getByRole("button", { name: "Saved projects", exact: true }).click();
    await expect(page.getByText("No saved projects loaded. Create one or import a project file.")).toBeVisible();
    await expect(page.getByRole("button", { name: /First tab wins · revision/ })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Timeline playback" })).toHaveCount(0);
  } finally { await other.close(); }
});

test("real Free admission refuses long timelines, refunds cancelled preparation and counts three explicit starts", async ({ page }, testInfo) => {
  await openAudioStudio(page, "other");
  await page.getByRole("button", { name: "Saved projects", exact: true }).click();
  await page.getByRole("button", { name: "New timeline", exact: true }).click();
  const editor = page.getByRole("region", { name: "Timeline editor" });
  const playback = editor.getByRole("region", { name: "Timeline playback" });
  const transport = playback.getByRole("status", { name: "Timeline transport" });
  const play = playback.getByRole("button", { name: /Play saved timeline/ });
  await editor.getByLabel("Duration (frames)").fill("52964100");
  await editor.getByRole("button", { name: "Save timeline" }).click();
  await expect(editor.getByText("Saved · revision 1")).toBeVisible();
  await expect(playback.getByText(/3 of 3 Free starts remaining/)).toBeVisible();
  await play.click();
  await expect(playback.getByRole("alert")).toBeVisible();
  await expect(transport).toHaveText("No timeline playing");
  expect(await page.evaluate(() => performance.getEntriesByType("resource").filter(entry => entry.name.includes("tonal-worklet")).length)).toBe(0);
  await expect(playback.getByText(/3 of 3 Free starts remaining/)).toBeVisible();
  await editor.getByLabel("Duration (frames)").fill("441000");
  await editor.getByRole("button", { name: "Save timeline" }).click();
  await expect(editor.getByText("Saved · revision 2")).toBeVisible();

  let deliver!: () => void, admitted!: () => void;
  const held = new Promise<void>(resolve => { deliver = resolve; });
  const received = new Promise<void>(resolve => { admitted = resolve; });
  const admissions: Array<{ status: number; intent_id: string; source_key: string; duration_s: number }> = [];
  const path = "**/api/v1/membership/listening/admissions";
  const cancelPath = "**/api/v1/membership/listening/admissions/*/cancel";
  const cancellationRequests: Array<{ url: string; status: number }> = [];
  await page.route(cancelPath, async route => {
    const response = await route.fetch({ url: route.request().url().replace(/https?:\/\/[^/]+/, "http://127.0.0.1:8767") });
    cancellationRequests.push({ url: route.request().url(), status: response.status() });
    // The real server commits cancellation; only its first browser acknowledgment is lost.
    if (cancellationRequests.length === 1) await route.abort("failed");
    else await route.fulfill({ response });
  });
  await page.route(path, async route => {
    const response = await route.fetch({ url: "http://127.0.0.1:8767/api/v1/membership/listening/admissions" });
    admissions.push({ status: response.status(), ...route.request().postDataJSON() });
    admitted(); await held; await route.fulfill({ response });
  });
  try {
    await play.click(); await received;
    expect(admissions[0].status).toBe(200); expect(admissions[0].duration_s).toBe(10);
    expect(admissions[0].source_key).toMatch(/^plan:studio-[a-f0-9]{32}\.r2\.[a-f0-9]{64}$/);
    await playback.getByRole("button", { name: "Stop timeline" }).click();
    deliver();
    await expect(playback.getByRole("alert")).toContainText("could not be confirmed");
    await expect(play).toBeDisabled();
    expect(cancellationRequests).toHaveLength(1); expect(cancellationRequests[0].status).toBe(200);
    await playback.getByRole("button", { name: "Retry allowance update" }).click();
    await expect(playback.getByRole("button", { name: "Retry allowance update" })).toHaveCount(0);
    await expect(playback.getByRole("alert")).toHaveCount(0); await expect(play).toBeEnabled();
    expect(cancellationRequests).toHaveLength(2);
    expect(cancellationRequests[1]).toEqual(cancellationRequests[0]);
    expect(admissions).toHaveLength(1);
    await expect(playback.getByText(/3 of 3 Free starts remaining/)).toBeVisible();
    await expect(transport).toHaveText("No timeline playing");
    expect(await page.evaluate(() => performance.getEntriesByType("resource").filter(entry => entry.name.includes("tonal-worklet")).length)).toBe(0);
  } finally { deliver(); await page.unroute(path); await page.unroute(cancelPath); }

  for (const remaining of [2, 1, 0]) {
    await play.click(); await expect(transport).toContainText("Playing saved revision 2");
    await expect(playback.getByText(new RegExp(`${remaining} of 3 Free starts remaining`))).toBeVisible();
    await playback.getByRole("button", { name: "Pause timeline" }).click();
    await expect(transport).toContainText("paused");
    await playback.getByRole("button", { name: "Resume timeline" }).click();
    await playback.getByRole("button", { name: "Stop timeline" }).click();
    await expect(transport).toHaveText("No timeline playing");
  }
  await play.click(); await expect(playback.getByRole("alert")).toBeVisible();
  await expect(transport).toHaveText("No timeline playing");
  await expect(playback.getByText(/0 of 3 Free starts remaining/)).toBeVisible();
  await testInfo.attach("real-cancelled-admission", { body: JSON.stringify(admissions), contentType: "application/json" });
  await testInfo.attach("real-cancellation-lost-ack-retry", { body: JSON.stringify(cancellationRequests), contentType: "application/json" });
});
