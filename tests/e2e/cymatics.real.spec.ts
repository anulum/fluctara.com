// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual cymatics PNG, SQL, audio and replay browser flows
import { readFileSync } from "node:fs";
import { chromium, expect, test, type Page, type APIResponse } from "@playwright/test";
import { KINDS } from "../../src/lib/cymatics/contracts";
import { cymaticsMessages } from "../../src/lib/cymatics/messages";
import { SESSION_EPOCH_KEY } from "../../src/lib/session-transition";
import { attachWithNativeTabs } from "../native-tabs";
import { HANGING_STEP_MS } from "../../config/test/limits";

interface LocalSession { token: string; csrf: string; user: { id: string; email: string; display_name: string } }

interface SpectrumObservation { peak_frequency: number | null; sample_rate: number; signal: number[] }

function frameText(payload: string | Buffer): string {
  return typeof payload === "string" ? payload : payload.toString("utf8");
}

/** Record HTTP and `/ws/cymatics` spectrum requests. */
function watchSpectrumSends(page: Page, frames: { signal: number[]; sample_rate: number; via: "ws" | "http" }[]): void {
  page.on("request", (request) => {
    if (new URL(request.url()).pathname !== "/api/v1/cymatics/spectrum") return;
    const body = request.postDataJSON() as { signal: number[]; sample_rate: number };
    frames.push({ ...body, via: "http" });
  });
  page.on("websocket", (socket) => {
    if (new URL(socket.url()).pathname !== "/ws/cymatics") return;
    socket.on("framesent", (event) => {
      const row = JSON.parse(frameText(event.payload)) as { action?: string; signal?: number[]; sample_rate?: number };
      if (row.action === "spectrum" && row.signal && row.sample_rate) frames.push({ signal: row.signal, sample_rate: row.sample_rate, via: "ws" });
    });
  });
}

/** The next successful spectrum result, from the socket or the HTTP fallback. */
function nextSpectrum(page: Page): Promise<SpectrumObservation> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The spectrum observation did not arrive")), HANGING_STEP_MS);
    const finish = (body: SpectrumObservation) => { clearTimeout(timer); resolve(body); };
    page.on("response", async (response) => {
      if (new URL(response.url()).pathname !== "/api/v1/cymatics/spectrum" || response.status() !== 200) return;
      const body = await response.json() as Omit<SpectrumObservation, "signal">;
      const sent = response.request().postDataJSON() as { signal: number[] };
      finish({ ...body, signal: sent.signal });
    });
    page.on("websocket", (socket) => {
      if (new URL(socket.url()).pathname !== "/ws/cymatics") return;
      let signal: number[] = [];
      socket.on("framesent", (event) => {
        const row = JSON.parse(frameText(event.payload)) as { action?: string; signal?: number[] };
        if (row.action === "spectrum" && row.signal) signal = row.signal;
      });
      socket.on("framereceived", (event) => {
        const body = JSON.parse(frameText(event.payload)) as { type?: string; peak_frequency: number | null; sample_rate: number };
        if (body.type === "spectrum") finish({ ...body, signal });
      });
    });
  });
}

test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus || !await page.locator("audio").count()) return;
  const media = await page.locator("audio").evaluateAll((elements) => elements.map((element) => {
    const audio = element as HTMLAudioElement;
    return { currentTime: audio.currentTime, duration: audio.duration, paused: audio.paused, readyState: audio.readyState, networkState: audio.networkState, errorCode: audio.error?.code ?? null };
  }));
  const session = await page.context().newCDPSession(page);
  try {
    const prototype = await session.send("Runtime.evaluate", { expression: "AudioContext.prototype" });
    const contexts = await session.send("Runtime.queryObjects", { prototypeObjectId: prototype.result.objectId!, objectGroup: "cymatics-audio-failure" });
    const states = await session.send("Runtime.callFunctionOn", {
      objectId: contexts.objects.objectId!, returnByValue: true,
      functionDeclaration: "function() { return Array.from(this, context => ({ state: context.state, sampleRate: context.sampleRate, currentTime: context.currentTime })); }",
    });
    await info.attach("actual-audio-lifetime", { body: Buffer.from(JSON.stringify({ media, contexts: states.result.value }, null, 2)), contentType: "application/json" });
  } finally {
    await session.send("Runtime.releaseObjectGroup", { objectGroup: "cymatics-audio-failure" });
    await session.detach();
  }
});

async function openWorkspace(page: Page, account = 0, language = "en") {
  const session = (JSON.parse(readFileSync("output/playwright/cymatics-real-state.json", "utf8")) as LocalSession[])[account];
  await page.context().addCookies([
    { name: "fl_access", value: session.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: session.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" },
  ]);
  await page.addInitScript(({ user, language }) => {
    localStorage.setItem("fluctara_user", JSON.stringify(user)); localStorage.setItem("fluctara_language", language);
  }, { user: session.user, language });
  await page.goto("http://127.0.0.1:3117/cymatics");
  await expect(page.getByRole("button", { name: cymaticsMessages(language).render, exact: true })).toBeEnabled();
}

function localTone(frequency: number, sampleRate = 44100, seconds = 12): Buffer {
  const count = sampleRate * seconds;
  const wav = Buffer.alloc(44 + count * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24); wav.writeUInt32LE(sampleRate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(count * 2, 40);
  for (let index = 0; index < count; index++) wav.writeInt16LE(Math.round(8000 * Math.sin(2 * Math.PI * frequency * index / sampleRate)), 44 + index * 2);
  return wav;
}

for (const kind of KINDS) test(`${kind}: real pixels, exact downloads and SQL replay`, async ({ page }) => {
  const m = cymaticsMessages("en"); const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openWorkspace(page); await page.getByLabel(m.width, { exact: true }).fill("97"); await page.getByLabel(m.height, { exact: true }).fill("49");
    await page.getByLabel(m.kind, { exact: true }).selectOption(kind);
    const wire = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/cymatics/images" && response.status() === 200);
    await page.getByRole("button", { name: m.render, exact: true }).click();
    const result = await (await wire).json();
    await expect(page.getByRole("link", { name: m.png, exact: true })).toBeVisible();
    const image = page.getByRole("img", { name: m.kinds[kind], exact: true });
    expect(await image.evaluate((element: HTMLImageElement) => [element.naturalWidth, element.naturalHeight])).toEqual([97, 49]);
    const pngDownload = page.waitForEvent("download"); await page.getByRole("link", { name: m.png, exact: true }).click();
    expect(readFileSync((await (await pngDownload).path())!)).toEqual(Buffer.from(result.image_base64, "base64"));
    const jsonDownload = page.waitForEvent("download"); await page.getByRole("link", { name: m.json, exact: true }).click();
    const exported = JSON.parse(readFileSync((await (await jsonDownload).path())!, "utf8"));
    expect(exported.image.study).toEqual(result.study); expect(exported.implementation).toBe(result.implementation);
    expect(exported.qualified_visual_output).toBe(false);
  await page.getByRole("button", { name: m.save, exact: true }).click(); await expect(page.getByText(m.saved, { exact: true })).toBeVisible();
  await page.reload(); await expect(page.getByLabel(m.kind, { exact: true })).toHaveValue(kind);
  await expect(page.getByLabel(m.width, { exact: true })).toHaveValue("97");
  await page.getByRole("button", { name: m.remove, exact: true }).click(); await expect(page.getByText(m.removed, { exact: true })).toBeVisible();
  await page.reload(); await expect(page.getByLabel(m.kind, { exact: true })).toHaveValue("chladni");
  expect(errors).toEqual([]);
});

test("keyboard entry preserves decimal and signed controls through actual rendering", async ({ page }) => {
  const m = cymaticsMessages("en"); await openWorkspace(page);
  const frequency = page.getByLabel(m.frequency, { exact: true });
  await frequency.fill(""); await frequency.pressSequentially("7.83"); await expect(frequency).toHaveValue("7.83");
  await page.getByLabel(m.kind, { exact: true }).selectOption("faraday");
  const amplitude = page.getByLabel(m.amplitude, { exact: true });
  await amplitude.fill(""); await amplitude.pressSequentially("0.25"); await expect(amplitude).toHaveValue("0.25");
  await page.getByLabel(m.kind, { exact: true }).selectOption("lissajous");
  const phase = page.getByLabel(m.phase, { exact: true });
  await phase.fill(""); await phase.pressSequentially("-0.75"); await expect(phase).toHaveValue("-0.75");
  const response = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/cymatics/images" && response.status() === 200);
  await page.getByRole("button", { name: m.render, exact: true }).click(); expect((await (await response).json()).study.phase).toBe(-0.75);
});

test("actual local playback sends bounded observed PCM only after consent and stops with real motion/source transitions", async ({ page }) => {
  const m = cymaticsMessages("en"); const pcm: number[][] = [];
  const observationRates: number[] = [];
  const frames: { signal: number[]; sample_rate: number; via: "ws" | "http" }[] = [];
  watchSpectrumSends(page, frames);
  await openWorkspace(page); await page.getByLabel(m.kind, { exact: true }).selectOption("spectrum");
  await page.getByLabel(m.width, { exact: true }).fill("64"); await page.getByLabel(m.height, { exact: true }).fill("32");
  await page.getByLabel(m.audioFile, { exact: true }).setInputFiles({ name: "local-440.wav", mimeType: "audio/wav", buffer: localTone(440) });
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0);
  expect(pcm).toHaveLength(0);
  const spectrum = nextSpectrum(page);
  await page.getByLabel(m.consent, { exact: true }).check();
  const observed = await spectrum;
  if (observed.peak_frequency === null) throw new Error("The tone produced no spectral peak");
  const seen = frames.splice(0);
  // With a healthy backend every observation travels on the socket; HTTP is only the fallback.
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every((frame) => frame.via === "ws")).toBe(true);
  pcm.push(...seen.map((frame) => frame.signal));
  observationRates.push(...seen.map((frame) => frame.sample_rate));
  expect(Math.abs(observed.peak_frequency - 440)).toBeLessThanOrEqual(observed.sample_rate / 2048);
  await expect(page.getByRole("link", { name: m.png, exact: true })).toBeVisible();
  expect(pcm.every((frame) => frame.length === 2048 && frame.some((value) => value !== 0))).toBe(true);
  expect(observationRates.every((rate) => rate === 44100 || rate === 48000)).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.getByLabel(m.consent, { exact: true })).not.toBeChecked();
  await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.getByLabel(m.consent, { exact: true })).not.toBeChecked();
  await page.getByLabel(m.audioFile, { exact: true }).setInputFiles({ name: "local-silent.wav", mimeType: "audio/wav", buffer: localTone(0) });
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0);
  const silent = nextSpectrum(page);
  await page.getByLabel(m.consent, { exact: true }).check(); expect((await silent).peak_frequency).toBeNull();
  await expect(page.getByText(m.silence, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: m.stop, exact: true }).click();
  await expect(page.getByLabel(m.consent, { exact: true })).not.toBeChecked();
  await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBe(0);
});

test("lifecycle: Slovak controls, frozen JSON, explicit import and saved replay use the actual application", async ({ page }) => {
  const m = cymaticsMessages("sk");
  await openWorkspace(page, 0, "sk");
  await expect(page.getByRole("heading", { name: m.title, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Kymatika Lab", exact: true })).toHaveAttribute("href", "/cymatics");
  await page.getByLabel(m.width, { exact: true }).fill("32");
  await page.getByLabel(m.height, { exact: true }).fill("16");
  for (const kind of KINDS) {
    await page.getByLabel(m.kind, { exact: true }).selectOption(kind);
    await page.getByRole("button", { name: m.render, exact: true }).click();
    await expect(page.getByRole("img", { name: m.kinds[kind], exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: m.json, exact: true })).toBeVisible();
  }
  await page.getByLabel(m.phase, { exact: true }).fill("-0.75");
  await expect(page.getByText(m.edited, { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: m.json, exact: true }).click();
  const replay = readFileSync((await (await download).path())!);
  expect(JSON.parse(replay.toString()).image.study).toMatchObject({ kind: "scpn", phase: 0 });
  await page.getByRole("button", { name: m.save, exact: true }).click();
  await expect(page.getByText(m.saved, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: m.load, exact: true }).click();
  await expect(page.getByLabel(m.phase, { exact: true })).toHaveValue("0");
  await page.getByLabel(m.kind, { exact: true }).selectOption("faraday");
  await page.getByLabel(m.import, { exact: true }).setInputFiles({ name: "private-replay.json", mimeType: "application/json", buffer: replay });
  await expect(page.getByText(m.imported, { exact: true })).toBeVisible();
  await expect(page.getByLabel(m.kind, { exact: true })).toHaveValue("scpn");
  await expect(page.getByLabel(m.consent, { exact: true })).not.toBeChecked();
  await expect(page.locator("audio")).toHaveCount(0);
  await page.getByRole("button", { name: m.remove, exact: true }).click();
  await expect(page.getByText(m.removed, { exact: true })).toBeVisible();
});

test("lifecycle: app reduced motion pauses actual audio, revokes consent and preserves a still", async ({ page }) => {
  const m = cymaticsMessages("en");
  await openWorkspace(page);
  await page.getByLabel(m.width, { exact: true }).fill("32");
  await page.getByLabel(m.height, { exact: true }).fill("16");
  await page.getByRole("button", { name: m.render, exact: true }).click();
  await expect(page.getByRole("link", { name: m.png, exact: true })).toBeVisible();
  await page.getByLabel(m.audioFile, { exact: true }).setInputFiles({ name: "motion.wav", mimeType: "audio/wav", buffer: localTone(440) });
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0);
  await page.getByLabel(m.consent, { exact: true }).check();
  await page.evaluate(() => { document.documentElement.dataset.reduceMotion = "true"; });
  await expect(page.getByLabel(m.consent, { exact: true })).not.toBeChecked();
  await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true);
  await expect(page.getByRole("link", { name: m.png, exact: true })).toBeVisible();
  await page.evaluate(() => { delete document.documentElement.dataset.reduceMotion; });
  await expect(page.getByRole("button", { name: m.play, exact: true })).toBeEnabled();
  await expect(page.getByLabel(m.consent, { exact: true })).not.toBeChecked();
  expect(await page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true);
});

test("lifecycle: an actual cookie-account transition removes the old image and pauses its local player", async ({ page }) => {
  const m = cymaticsMessages("en");
  await openWorkspace(page);
  await page.getByLabel(m.width, { exact: true }).fill("32");
  await page.getByLabel(m.height, { exact: true }).fill("16");
  await page.getByRole("button", { name: m.render, exact: true }).click();
  await expect(page.getByRole("link", { name: m.png, exact: true })).toBeVisible();
  await page.getByLabel(m.audioFile, { exact: true }).setInputFiles({ name: "private-owner.wav", mimeType: "audio/wav", buffer: localTone(440) });
  await page.getByRole("button", { name: m.play, exact: true }).click();
  const previousAudio = await page.locator("audio").elementHandle();
  await expect.poll(() => previousAudio!.evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0);
  const next = (JSON.parse(readFileSync("output/playwright/cymatics-real-state.json", "utf8")) as LocalSession[])[1];
  await page.context().addCookies([
    { name: "fl_access", value: next.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: next.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" },
  ]);
  await page.evaluate((key) => {
    const id = crypto.randomUUID();
    const epoch = JSON.stringify({ id, session: id, kind: "session" });
    localStorage.setItem(key, epoch);
    window.dispatchEvent(new StorageEvent("storage", { key, newValue: epoch }));
  }, SESSION_EPOCH_KEY);
  await expect(page.getByRole("button", { name: m.render, exact: true })).toBeEnabled();
  await expect(page.locator("audio")).toHaveCount(0);
  await expect(page.getByRole("link", { name: m.png, exact: true })).toHaveCount(0);
  await expect(page.getByLabel(m.width, { exact: true })).toHaveValue("512");
  expect(await previousAudio!.evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true);
  await previousAudio!.dispose();
});

test("lifecycle: a transport fault retains the still, revokes consent and clears after a successful explicit retry", async ({ page }) => {
  const m = cymaticsMessages("en");
  await openWorkspace(page);
  await page.getByLabel(m.kind, { exact: true }).selectOption("spectrum");
  await page.getByLabel(m.width, { exact: true }).fill("32");
  await page.getByLabel(m.height, { exact: true }).fill("16");
  await page.getByRole("button", { name: m.render, exact: true }).click();
  await expect(page.getByRole("link", { name: m.png, exact: true })).toBeVisible();
  const previous = await page.getByRole("img", { name: m.kinds.spectrum, exact: true }).getAttribute("src");
  await page.getByLabel(m.audioFile, { exact: true }).setInputFiles({ name: "retry.wav", mimeType: "audio/wav", buffer: localTone(440) });
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0);
  let blockSpectrum = true;
  await page.route("**/api/v1/cymatics/spectrum", (route) => blockSpectrum ? route.abort("failed") : route.fallback());
  await page.routeWebSocket(/\/ws\/cymatics$/, (socket) => {
    if (blockSpectrum) { socket.close(); return; }
    const server = socket.connectToServer();
    server.onMessage((message) => socket.send(message));
    socket.onMessage((message) => server.send(message));
  });
  await page.getByLabel(m.consent, { exact: true }).click();
  const following = page.getByRole("region", { name: m.audio, exact: true });
  await expect(following.getByRole("alert")).toHaveText(m.failed);
  await expect(page.getByLabel(m.consent, { exact: true })).not.toBeChecked();
  await expect(page.getByRole("img", { name: m.kinds.spectrum, exact: true })).toHaveAttribute("src", previous!);
  blockSpectrum = false;
  await page.unroute("**/api/v1/cymatics/spectrum");
  const rendered = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/cymatics/images" && response.status() === 200);
  await page.getByLabel(m.consent, { exact: true }).check();
  const actual = await (await rendered).json();
  expect(actual.study.signal).toHaveLength(2048);
  expect(actual.study.frequencies).toBeNull();
  await expect(following.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: m.stop, exact: true }).click();
});


async function startFollow(page: Page) {
  const m = cymaticsMessages("en");
  await openWorkspace(page);
  await page.getByLabel(m.kind, { exact: true }).selectOption("spectrum");
  await page.getByLabel(m.width, { exact: true }).fill("32");
  await page.getByLabel(m.height, { exact: true }).fill("16");
  await page.getByRole("button", { name: m.render, exact: true }).click();
  await expect(page.getByRole("link", { name: m.png, exact: true })).toBeVisible();
  await page.getByLabel(m.audioFile, { exact: true }).setInputFiles({ name: "first-440.wav", mimeType: "audio/wav", buffer: localTone(440) });
  await page.getByRole("button", { name: m.play, exact: true }).click();
  await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0);
  return m;
}

async function retainRealReply(page: Page, endpoint: "images" | "spectrum") {
  const received = Promise.withResolvers<APIResponse>();
  const released = Promise.withResolvers<void>();
  const settled = Promise.withResolvers<void>();
  if (endpoint === "spectrum") {
    await page.routeWebSocket(/\/ws\/cymatics$/, (socket) => {
      const server = socket.connectToServer();
      let held = false;
      server.onMessage(async (message) => {
        const text = frameText(message);
        if (!held) {
          held = true;
          const body = JSON.parse(text) as { peak_frequency?: number | null; sample_rate?: number };
          received.resolve({ status: () => 200, json: async () => body } as APIResponse);
          await released.promise;
        }
        socket.send(text);
        settled.resolve();
      });
      socket.onMessage((message) => server.send(message));
    });
  }
  await page.route(`**/api/v1/cymatics/${endpoint}`, async (route) => {
    try {
      const response = await route.fetch();
      received.resolve(response);
      await released.promise;
      await route.fulfill({ response });
    } catch (error) {
      received.reject(error);
    } finally { settled.resolve(); }
  }, { times: 1 });
  return { received: received.promise, release: () => released.resolve(), settled: settled.promise };
}

for (const endpoint of ["spectrum", "images"] as const) test(`in-flight: source replacement cancels the old actual ${endpoint} reply`, async ({ page }) => {
  const m = await startFollow(page);
  const previous = await page.getByRole("img", { name: m.kinds.spectrum, exact: true }).getAttribute("src");
  const previousAudio = await page.locator("audio").elementHandle();
  const held = await retainRealReply(page, endpoint);
  try {
    await page.getByLabel(m.consent, { exact: true }).check();
    const response = await held.received;
    expect(response.status()).toBe(200);
    const body = await response.json();
    if (endpoint === "spectrum") expect(Math.abs(body.peak_frequency - 440)).toBeLessThanOrEqual(body.sample_rate / 2048);
    else expect(body.study.signal).toHaveLength(2048);
    await page.getByLabel(m.audioFile, { exact: true }).setInputFiles({ name: "replacement-880.wav", mimeType: "audio/wav", buffer: localTone(880) });
    await expect(page.getByLabel(m.consent, { exact: true })).not.toBeChecked();
    expect(await previousAudio!.evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true);
    held.release(); await held.settled;
    await expect(page.getByRole("img", { name: m.kinds.spectrum, exact: true })).toHaveAttribute("src", previous!);
    expect(await page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true);
    await page.getByRole("button", { name: m.play, exact: true }).click();
    await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0);
    const spectrum = nextSpectrum(page);
    const rendered = page.waitForResponse((reply) => new URL(reply.url()).pathname === "/api/v1/cymatics/images" && reply.status() === 200);
    await page.getByLabel(m.consent, { exact: true }).check();
    const detected = await spectrum;
    if (detected.peak_frequency === null) throw new Error("The replacement produced no spectral peak");
    expect(Math.abs(detected.peak_frequency - 880)).toBeLessThanOrEqual(detected.sample_rate / 2048);
    const result = await (await rendered).json();
    expect(result.study.signal).toEqual(detected.signal);
    expect(result.study.sample_rate).toBe(detected.sample_rate);
    await expect(page.getByRole("img", { name: m.kinds.spectrum, exact: true })).not.toHaveAttribute("src", previous!);
    await page.getByRole("button", { name: m.stop, exact: true }).click();
    await previousAudio!.dispose();
  } finally { held.release(); }
});

test("in-flight: manual rendering wins over a delayed actual audio image", async ({ page }) => {
  const m = await startFollow(page);
  const held = await retainRealReply(page, "images");
  try {
    await page.getByLabel(m.consent, { exact: true }).check();
    expect((await held.received).status()).toBe(200);
    await page.getByLabel(m.kind, { exact: true }).selectOption("lissajous");
    await expect(page.getByLabel(m.consent, { exact: true })).not.toBeChecked();
    const rendered = page.waitForResponse((reply) => new URL(reply.url()).pathname === "/api/v1/cymatics/images" && reply.status() === 200);
    await page.getByRole("button", { name: m.render, exact: true }).click();
    expect((await (await rendered).json()).study.kind).toBe("lissajous");
    await expect(page.getByRole("img", { name: m.kinds.lissajous, exact: true })).toBeVisible();
    await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true);
    held.release(); await held.settled;
    await expect(page.getByRole("img", { name: m.kinds.spectrum, exact: true })).toHaveCount(0);
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: m.json, exact: true }).click();
    expect(JSON.parse(readFileSync((await (await download).path())!, "utf8")).image.study.kind).toBe("lissajous");
    await expect(page.getByLabel(m.consent, { exact: true })).toBeDisabled();
  } finally { held.release(); }
});

test("in-flight: account replacement discards an actual image reply from the previous account", async ({ page }) => {
  const m = await startFollow(page);
  const held = await retainRealReply(page, "images");
  const previousAudio = await page.locator("audio").elementHandle();
  try {
    await page.getByLabel(m.consent, { exact: true }).check();
    expect((await held.received).status()).toBe(200);
    const next = (JSON.parse(readFileSync("output/playwright/cymatics-real-state.json", "utf8")) as LocalSession[])[1];
    await page.context().addCookies([
      { name: "fl_access", value: next.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
      { name: "fl_csrf", value: next.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" },
    ]);
    await page.evaluate((key) => {
      const id = crypto.randomUUID(); const epoch = JSON.stringify({ id, session: id, kind: "session" });
      localStorage.setItem(key, epoch); window.dispatchEvent(new StorageEvent("storage", { key, newValue: epoch }));
    }, SESSION_EPOCH_KEY);
    await expect(page.getByRole("button", { name: m.render, exact: true })).toBeEnabled();
    await expect(page.locator("audio")).toHaveCount(0);
    expect(await previousAudio!.evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true);
    held.release(); await held.settled;
    await expect(page.getByRole("link", { name: m.png, exact: true })).toHaveCount(0);
    await expect(page.getByLabel(m.kind, { exact: true })).toHaveValue("chladni");
    await page.getByRole("button", { name: m.render, exact: true }).click();
    await expect(page.getByRole("img", { name: m.kinds.chladni, exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: m.kinds.spectrum, exact: true })).toHaveCount(0);
    await previousAudio!.dispose();
  } finally { held.release(); }
});


test("visibility: an actual background tab pauses audio and discards its in-flight spectrum", async ({ page: viewport }) => {
  const owner = await chromium.launch({ headless: false, args: ["--remote-debugging-port=9227"] });
  try {
    const attached = await attachWithNativeTabs(9227);
    try {
      const context = attached.contexts()[0];
      const page = await context.newPage();
      await page.setViewportSize(viewport.viewportSize()!);
      const m = await startFollow(page);
      const previous = await page.getByRole("img", { name: m.kinds.spectrum, exact: true }).getAttribute("src");
      const held = await retainRealReply(page, "spectrum");
      try {
        await page.getByLabel(m.consent, { exact: true }).check();
        expect((await held.received).status()).toBe(200);
        const other = await context.newPage();
        await other.bringToFront();
        await page.waitForFunction(() => document.visibilityState === "hidden");
        await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true);
        await expect(page.getByLabel(m.consent, { exact: true })).not.toBeChecked();
        held.release(); await held.settled;
        await page.bringToFront();
        await page.waitForFunction(() => document.visibilityState === "visible");
        await expect(page.getByRole("button", { name: m.play, exact: true })).toBeEnabled();
        await expect(page.getByLabel(m.consent, { exact: true })).not.toBeChecked();
        expect(await page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(true);
        await expect(page.getByRole("img", { name: m.kinds.spectrum, exact: true })).toHaveAttribute("src", previous!);
        await other.close();
        await page.close();
      } finally { held.release(); }
    } finally { await attached.close(); }
  } finally { await owner.close(); }
});
