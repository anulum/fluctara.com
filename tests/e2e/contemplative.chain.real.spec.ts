// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account clock, admitted geometry pixels and simulation provenance
import { readFileSync } from "node:fs";
import { test, expect, type Page, type WebSocket } from "@playwright/test";

test.use({ timezoneId: "Asia/Tokyo" });

test.beforeEach(async ({ page }) => {
  const { subject } = JSON.parse(
    readFileSync("output/playwright/chains-c3-state.json", "utf8"),
  ) as { subject: { user: { email: string }; password: string } };
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(subject.user.email);
  await page.getByPlaceholder("Password (min 8 characters)").fill(subject.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/session\/?$/);
});

test("account meridian clock overrides browser time and labels every correspondence", async ({
  page,
  baseURL,
}) => {
  const csrf = (await page.context().cookies()).find((c) => c.name === "fl_csrf")!;
  const zone = "America/Los_Angeles";
  const response = await page.request.patch("/api/v1/auth/preferences", {
    headers: { "X-CSRF-Token": csrf.value, Origin: baseURL! },
    data: { preferences: { time_zone: zone } },
  });
  expect(response.status()).toBe(200);
  const localHour = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    timeZone: zone,
    hourCycle: "h23",
  });
  // Navigation can cross an hour boundary. Check one snapshot against the account clock
  // on either side of the render and ask the server about that same hour.
  const before = Number(localHour.format(new Date()));
  await page.goto("/body-atlas");
  const label = await page.getByText(`${zone} · Local hour`).innerText();
  const after = Number(localHour.format(new Date()));
  const hour = [before, after].find((value) =>
    label.startsWith(`${zone} · Local hour ${value}:00 · `),
  );
  expect(hour, label).toBeDefined();
  const active = await page.request.get("/api/v1/atlas/active-meridian?hour=" + hour);
  expect(active.status()).toBe(200);
  const { name } = (await active.json()) as { name: string };
  expect(label).toContain(`${zone} · Local hour ${hour}:00 · ${name}`);
  await expect(page.locator('main button [data-evidence="esoteric_tradition"]')).toHaveCount(7);
  await expect(page.locator('main button [data-evidence="cultural_tradition"]')).toHaveCount(12);
  await page.getByRole("button", { name: "L16", exact: true }).click();
  await expect(page.getByText(/L16 · Crown/)).toBeVisible();
});

/** Read the admitted surface itself and check every displayed channel. */
async function pixels(page: Page) {
  return page.getByTestId("sacred-geometry-canvas").evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const linear = (u: number) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
    let hash = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = linear(data[i] / 255),
        g = linear(data[i + 1] / 255),
        b = linear(data[i + 2] / 255);
      if (
        data[i + 3] !== 255 ||
        Math.abs(0.2126 * r + 0.7152 * g + 0.0722 * b - 0.18) > 0.005 ||
        r / (r + g + b) > 0.72
      )
        return null;
      hash = (Math.imul(hash, 31) + data[i] * 65536 + data[i + 1] * 256 + data[i + 2]) | 0;
    }
    return hash;
  });
}

/** Measure a component of the left PCM channel in the actual two-second export. */
function carrierAmplitude(wav: Buffer, hz: number): number {
  const sampleRate = wav.readUInt32LE(24);
  const stride = wav.readUInt16LE(32);
  expect(sampleRate).toBe(44100);
  expect(stride).toBe(4);
  expect(wav.readUInt16LE(34)).toBe(16);
  const first = wav.indexOf("data", 36, "ascii") + 8;
  expect(first).toBeGreaterThanOrEqual(44);
  let real = 0;
  let imaginary = 0;
  for (let index = 0; index < sampleRate * 2; index++) {
    const phase = (2 * Math.PI * hz * index) / sampleRate;
    const value = wav.readInt16LE(first + index * stride) / 32768;
    real += value * Math.cos(phase);
    imaginary += value * Math.sin(phase);
  }
  return Math.hypot(real, imaginary) / sampleRate;
}

test("all six presets, geometry, live field and audible carrier WAV", async ({ page }) => {
  await page.goto("/sacred-geometry");
  const canvas = page.getByTestId("sacred-geometry-canvas");
  await expect(canvas).toHaveAttribute("data-backend", /^(webgl2|webgpu)$/);
  await expect.poll(() => pixels(page)).not.toBeNull();
  const before = await pixels(page);
  await page.getByRole("button", { name: "P1", exact: true }).click();
  await expect
    .poll(async () => {
      const after = await pixels(page);
      return after !== null && after !== before;
    })
    .toBe(true);
  const modes = page.locator("main select").first();
  const patterns = page.locator("main select").last();
  const expected: Record<string, number[]> = {
    theurgic: [125.28],
    healing: [528, 432],
    meditation: [128],
    cosmic: [136.1, 272.2],
    focus: [112],
    creativity: [160],
  };
  const signatures = new Set<number | null>();
  for (let i = 0; i < 6; i++) {
    await modes.selectOption({ index: i });
    await patterns.selectOption({ index: i });
    await expect(page.getByRole("button", { name: "Render audible carrier WAV" })).toBeEnabled();
    await expect.poll(() => pixels(page)).not.toBeNull();
    signatures.add(await pixels(page));
    const rendered = page.waitForResponse(
      (res) => res.url().endsWith("/api/v1/vibrana/audio") && res.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Render audible carrier WAV" }).click();
    const wav = await (await rendered).body();
    for (const hz of expected[await modes.inputValue()]) {
      expect(carrierAmplitude(wav, hz)).toBeGreaterThan(0.01);
    }
    const audio = page.locator("main audio");
    await expect(audio).toHaveCount(1);
    await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.duration)).toBeCloseTo(2, 1);
    await page.getByText("Clear rendered WAV").click();
  }
  expect(signatures.size).toBe(6);
  await page.getByText("Start session", { exact: true }).click();
  const first = await pixels(page);
  await expect
    .poll(async () => {
      const next = await pixels(page);
      return next !== null && next !== first;
    })
    .toBe(true);
  await page.getByText("Stop session", { exact: true }).click();
});

test("manual zero needs consent over both transports and cannot become measured", async ({
  page,
}) => {
  await page.goto("/privacy");
  const card = page.locator("article").filter({
    has: page.getByRole("heading", { name: "Optional biometric and sensor processing" }),
  });
  await expect(card).toBeVisible();
  if (await card.getByText("Allowed", { exact: true }).isVisible())
    await card.getByText("Withdraw", { exact: true }).click();
  await expect(card.getByRole("button", { name: "Allow", exact: true })).toBeVisible();
  const live: WebSocket[] = [];
  page.on("websocket", (ws) => {
    if (ws.url().includes("/ws/lazarus/")) live.push(ws);
  });
  for (const allowed of [false, true]) {
    if (allowed) {
      await page.goto("/privacy");
      await card.getByRole("button", { name: "Allow", exact: true }).click();
      await expect(card.getByText("Allowed", { exact: true })).toBeVisible();
    }
    await page.goto("/coherence");
    await page.getByText("Start simulation", { exact: true }).click();
    await page.getByText("Step phase evolution").click();
    await expect(page.locator('[data-provenance="simulated"]')).toBeVisible();
    await page.getByRole("checkbox", { name: /manual coherence/ }).check();
    await page.locator('main input[type="number"]').fill("0");
    await page.getByText("Step phase evolution").click();
    const feedback = allowed
      ? page.locator('[data-provenance="manual"]')
      : page.locator('main [role="alert"]').filter({ hasText: "Optional manual input" });
    await expect(feedback).toBeVisible();
    await page.getByRole("checkbox", { name: /manual coherence/ }).uncheck();
    await page.getByText("Step phase evolution").click();
    await expect(page.locator('[data-provenance="simulated"]')).toBeVisible();
    await page.getByRole("checkbox", { name: /manual coherence/ }).check();
    await page.getByText("Step over WebSocket").click();
    await expect(feedback).toBeVisible();
    // Without the choice the page refuses the value before it opens a connection.
    expect(live).toHaveLength(allowed ? 1 : 0);
    const closed = live[0]?.waitForEvent("close");
    await page.getByText("Stop session", { exact: true }).click();
    await closed;
    await expect(page.getByText("Start simulation", { exact: true })).toBeVisible();
  }
  await page.goto("/privacy");
  await card.getByText("Withdraw", { exact: true }).click();
  await expect(card.getByText("Not allowed", { exact: true })).toBeVisible();
});
