// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual Chromium, frontend, FastAPI, auth and SQLite visual evidence
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

interface RuntimeState {
  token: string;
  csrf: string;
  user: { id: string; email: string; display_name: string };
}

function runtimeState(): RuntimeState {
  return JSON.parse(readFileSync("output/visual-real-state.json", "utf8")) as RuntimeState;
}

async function openSession(page: Page, reducedMotion: "reduce" | "no-preference") {
  const state = runtimeState();
  await page.context().addCookies([
    {
      name: "fl_access",
      value: state.token,
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
      sameSite: "Strict",
    },
    {
      name: "fl_csrf",
      value: state.csrf,
      domain: "127.0.0.1",
      path: "/",
      httpOnly: false,
      sameSite: "Strict",
    },
  ]);
  await page.addInitScript((user) => {
    window.localStorage.setItem("fluctara_user", JSON.stringify(user));
  }, state.user);
  await page.emulateMedia({ reducedMotion });
  await page.goto("/session");
  await page.getByRole("button", { name: "Compile current setup" }).click();
  await expect(page.getByRole("heading", { name: "Calibrated visual output" })).toBeVisible();
}

async function confirmScreening(page: Page) {
  // The session page also offers the ambient background's "Remember background on this device" box.
  await page.getByRole("checkbox", { name: /I reviewed the flashing-light warning/ }).check();
  await expect(page.getByRole("button", { name: "Start visual output" })).toBeEnabled();
}

function observeDeliveryEvents(page: Page): Array<Record<string, unknown>> {
  const events: Array<Record<string, unknown>> = [];
  page.on("requestfinished", (request) => {
    if (
      request.method() === "POST" &&
      request.url().includes("/api/v1/delivery/receipts/") &&
      request.url().endsWith("/events")
    ) {
      events.push(request.postDataJSON() as Record<string, unknown>);
    }
  });
  return events;
}

test("reduced motion selects the static visual substitute", async ({ page }) => {
  await openSession(page, "reduce");
  await expect(page.getByText(/Static visual alternative active/)).toBeVisible();
});

test("visual actuation remains disabled before explicit screening", async ({ page }) => {
  await openSession(page, "no-preference");
  await expect(page.getByRole("button", { name: "Start visual output" })).toBeDisabled();
});

test("stable Chromium timing writes an executor delivery event", async ({ page }) => {
  const events = observeDeliveryEvents(page);
  await openSession(page, "no-preference");
  await confirmScreening(page);
  await page.getByRole("button", { name: "Start visual output" }).click();
  await expect.poll(() => events.some((event) => event.checkpoint === "delivered")).toBe(true);
});

test("the local stop control writes a stopped event", async ({ page }) => {
  const events = observeDeliveryEvents(page);
  await openSession(page, "no-preference");
  await confirmScreening(page);
  await page.getByRole("button", { name: "Start visual output" }).click();
  await page.getByRole("button", { name: "Stop visual output" }).click();
  await expect.poll(() => events.some((event) => event.checkpoint === "stopped")).toBe(true);
});
