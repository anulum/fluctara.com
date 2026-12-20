// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Vagal rhythms and protocol audio against the real API
//
// Signs in through the real UI and renders through the native queued generators; the
// downloaded WAV bytes are decoded here. Chromium does not pass AudioWorklet module
// requests through Playwright routing, so under the routed first-party hostnames the
// live player cannot load its worklet. The shipped worklet is therefore played in a
// separate, unrouted context from the loopback export origin.
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { test, expect, openAudioStudio } from "./audio-runtime";

interface Wav {
  channels: number;
  rate: number;
  left: Float64Array;
  right: Float64Array;
}

/** Decode a 16-bit PCM RIFF WAV into left and right samples scaled to [-1, 1]. */
function decodeWav(bytes: Buffer): Wav {
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(bytes.readUInt16LE(34)).toBe(16);
  const channels = bytes.readUInt16LE(22);
  const rate = bytes.readUInt32LE(24);
  let offset = 12;
  while (bytes.toString("ascii", offset, offset + 4) !== "data") offset += 8 + bytes.readUInt32LE(offset + 4);
  const frames = bytes.readUInt32LE(offset + 4) / (2 * channels);
  const left = new Float64Array(frames);
  const right = new Float64Array(frames);
  for (let frame = 0; frame < frames; frame++) {
    const base = offset + 8 + frame * 2 * channels;
    left[frame] = bytes.readInt16LE(base) / 32767;
    right[frame] = bytes.readInt16LE(base + 2 * (channels - 1)) / 32767;
  }
  return { channels, rate, left, right };
}

/** Spectral power of `samples` at exactly `hz` over `[startS, stopS)` (Goertzel). */
function powerAt(samples: Float64Array, rate: number, hz: number, startS: number, stopS: number): number {
  const coefficient = 2 * Math.cos((2 * Math.PI * hz) / rate);
  let previous = 0;
  let before = 0;
  for (let index = Math.round(startS * rate); index < Math.round(stopS * rate); index++) {
    const current = samples[index] + coefficient * previous - before;
    before = previous;
    previous = current;
  }
  return previous * previous + before * before - coefficient * previous * before;
}

/** Click a Download WAV button and return the downloaded bytes. */
async function download(page: Page, scope: ReturnType<Page["locator"]>): Promise<Buffer> {
  const [file] = await Promise.all([page.waitForEvent("download"), scope.getByRole("button", { name: "Download WAV", exact: true }).click()]);
  const path = await file.path();
  return readFile(path);
}

test("the shipped vagal worklet plays each ear's tone in a real browser audio context", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    await page.goto("http://127.0.0.1:3101/offline.html");
    const powers = await page.evaluate(async () => {
      const rate = 48_000;
      const audio = new OfflineAudioContext({ numberOfChannels: 2, length: rate * 2, sampleRate: rate });
      // The export ships each worklet once, at the immutable URL the integrity manifest names.
      const manifestResp = await fetch("/runtime-module-integrity.json");
      if (!manifestResp.ok) throw new Error(`Manifest HTTP ${manifestResp.status}`);
      const manifest = (await manifestResp.json()) as { immutable: Record<string, string> };
      const vagalUrl = manifest.immutable["/vagal-worklet.js"];
      if (!vagalUrl) throw new Error("The integrity manifest does not list /vagal-worklet.js");
      await audio.audioWorklet.addModule(vagalUrl);
      const node = new AudioWorkletNode(audio, "fluctara-vagal-rhythm-v1", {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
        processorOptions: { voice: { mode: "low_frequency", delivery: "binaural", carrierHz: 440, intensity: 0.5 }, fadeSeconds: 0.05 },
      });
      node.connect(audio.destination);
      const buffer = await audio.startRendering();
      const power = (channel: number, hz: number) => {
        const samples = buffer.getChannelData(channel);
        const coefficient = 2 * Math.cos((2 * Math.PI * hz) / rate);
        let previous = 0;
        let before = 0;
        for (let index = rate / 10; index < samples.length; index++) {
          const current = samples[index] + coefficient * previous - before;
          before = previous;
          previous = current;
        }
        return previous * previous + before * before - coefficient * previous * before;
      };
      return { left440: power(0, 440), left441: power(0, 441), right440: power(1, 440), right441: power(1, 441) };
    });
    expect(powers.left440).toBeGreaterThan(20 * powers.left441);
    expect(powers.right441).toBeGreaterThan(20 * powers.right440);
  } finally {
    await context.close();
  }
});

test("vagal rhythms render binaurally on the chosen carrier from the signed-in player", async ({ page }) => {
  test.setTimeout(180_000);
  await openAudioStudio(page, "protocols");
  const choices = await page.context().newPage();
  await choices.goto("https://app.fluctara.com/privacy");
  const personalisation = choices.locator("article").filter({
    has: choices.getByRole("heading", { name: "Optional personalisation", exact: true }),
  });
  await personalisation.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(personalisation.getByText("Allowed", { exact: true })).toBeVisible();
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === "fl_csrf");
  const status = await page.evaluate(async (token) => {
    const saved = await fetch("/api/v1/calibration/passport", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
      body: JSON.stringify({
        expected_revision: 0, idempotency_key: "vagal.hearing",
        components: { hearing: {
          output_device_label: "test headphones", provenance: "behavioral_psychophysics",
          measured_at: new Date().toISOString(),
          thresholds: ["left", "right"].map((ear) => ({ ear, frequency_hz: 1000, threshold_dbfs: -60 })),
        } },
      }),
    });
    return saved.status;
  }, csrf?.value ?? "");
  expect(status).toBe(200);
  const passport = page.waitForResponse("**/api/v1/calibration/passport", { timeout: 15000 });
  const consent = page.waitForResponse("**/api/v1/privacy/consent", { timeout: 15000 });
  const carrierHeaders: string[] = [];
  page.on("response", (response) => {
    if (response.headers()["x-fluctara-carrier-hz"]) carrierHeaders.push(response.headers()["x-fluctara-carrier-hz"]);
  });
  await page.goto("/vagus");
  const [record, decisions] = await Promise.all([passport, consent]);
  expect((await record.json()).passport.components.hearing.output_device_label).toBe("test headphones");
  expect(await decisions.json()).toContainEqual(expect.objectContaining({ purpose_id: "PUR-PERSONALISE", granted: true, state: "granted" }));
  await expect(page.getByRole("heading", { name: "Vagal rhythms" })).toBeVisible();

  const carrier = page.getByLabel("Carrier frequency in hertz", { exact: true });
  await carrier.fill("440");
  await carrier.blur();
  await page.getByRole("radio", { name: /Binaural/ }).check();
  await expect(page.getByTestId("ear-frequencies")).toHaveText("Left 440 Hz · Right 441 Hz · difference 1 Hz");
  await page.getByLabel("Duration (minutes)", { exact: true }).fill("1");

  await page.getByLabel("Raise carrier by 1 Hz").click();
  await page.getByLabel("Lower carrier by 1 Hz").click();
  await expect(page.getByTestId("ear-frequencies")).toHaveText("Left 440 Hz · Right 441 Hz · difference 1 Hz");

  await page.getByRole("button", { name: "Render 1 min WAV", exact: true }).click();
  await expect(page.getByText("vagus_low_frequency_440hz_binaural_60s.wav")).toBeVisible({ timeout: 120_000 });
  const wav = decodeWav(await download(page, page.locator("main")));
  expect([wav.channels, wav.rate, wav.left.length]).toEqual([2, 44_100, 60 * 44_100]);
  const ear = (samples: Float64Array, hz: number) => powerAt(samples, wav.rate, hz, 25, 35);
  expect(ear(wav.left, 440)).toBeGreaterThan(100 * ear(wav.left, 441));
  expect(ear(wav.right, 441)).toBeGreaterThan(100 * ear(wav.right, 440));

  expect(carrierHeaders).toContain("440");
  // Removing a cap from a playing element could raise its volume. Stop it first.
  await expect(page.getByLabel("I am listening on test headphones")).toBeVisible();
  await page.getByLabel("I am listening on test headphones").check();
  await page.getByRole("radio", { name: "20 dB" }).check();
  await expect(page.getByText(/Plays 20 dB above your threshold/)).toBeVisible();
  const player = page.getByText("vagus_low_frequency_440hz_binaural_60s.wav").locator("..");
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await expect(player.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  const audio = await player.locator("audio").elementHandle();
  expect(await audio.evaluate((element) => (element as HTMLAudioElement).paused)).toBe(false);
  await personalisation.getByRole("button", { name: "Withdraw", exact: true }).click();
  await expect(personalisation.getByText("Not allowed", { exact: true })).toBeVisible();
  await expect(page.getByText(/Plays 20 dB above your threshold/)).toHaveCount(0);
  await expect(player.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  expect(await audio.evaluate((element) => (element as HTMLAudioElement).paused)).toBe(true);
  await choices.close();
});

test("protocol audio shows server details, refuses an impossible notch and renders the pacer", async ({ page }) => {
  test.setTimeout(180_000);
  const tinnitusRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/protocols/tinnitus/generate")) tinnitusRequests.push(request.url());
  });
  await openAudioStudio(page, "protocols");
  await page.goto("/protocol-audio");

  const capacity = page.getByRole("region", { name: "Render capacity and results" });
  await expect(capacity.getByRole("status")).toContainText(" of 100");
  const remaining = async () => Number(/(\d+) of 100/.exec((await capacity.getByRole("status").textContent()) ?? "")?.[1]);
  const before = await remaining();

  const gamma = page.getByRole("region", { name: "40 Hz gamma" });
  await expect(gamma.getByText("Photosensitive epilepsy")).toBeVisible();
  await expect(gamma.getByText(/Headphones required/)).toBeVisible();

  const tinnitus = page.getByRole("region", { name: "Tinnitus sound" });
  await tinnitus.getByLabel(/Tinnitus frequency/).fill("250");
  await tinnitus.getByLabel(/Notch width/).fill("600");
  await tinnitus.getByRole("button", { name: "Render 10 min WAV", exact: true }).click();
  await expect(tinnitus.getByRole("alert")).toContainText("The notch must stay above 0 Hz");
  expect(tinnitusRequests).toEqual([]);

  const hrv = page.getByRole("region", { name: "HRV breathing pacer" });
  await hrv.getByLabel(/Breathing rate/).fill("5");
  await hrv.getByLabel(/Duration/).fill("1");
  await hrv.getByRole("button", { name: "Render 1 min WAV", exact: true }).click();
  await expect(hrv.getByText("protocol_hrv_60s.wav")).toBeVisible({ timeout: 120_000 });
  const wav = decodeWav(await download(page, hrv));
  expect([wav.channels, wav.rate, wav.left.length]).toEqual([2, 44_100, 60 * 44_100]);
  expect(wav.left.every((sample, index) => sample === wav.right[index])).toBe(true);
  // At the middle of a 5 breaths/min cycle the pacer sits at the top of its 300–400 Hz glide.
  const cycle = (samples: Float64Array, hz: number) => powerAt(samples, wav.rate, hz, 29.95, 30.05);
  expect(cycle(wav.left, 400)).toBeGreaterThan(cycle(wav.left, 300));

  await capacity.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(capacity.getByRole("status")).toContainText(`${before - 1} of 100`);
});
