// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native browser lifecycle and accessibility qualification controls
import type { BrowserCommandContext } from "vitest/node";
import type { Page } from "@playwright/test";

const backgrounds = new WeakMap<Page, Page>();

/** Change the actual browser media preference; no product state or browser API is replaced. */
async function signalReducedMotion({ page }: BrowserCommandContext, reduce: boolean): Promise<void> {
  await page.emulateMedia({ reducedMotion: reduce ? "reduce" : "no-preference" });
}

/** Move the owning native page behind another real tab without replacing visibility APIs. */
async function signalBackground({ page, context }: BrowserCommandContext, background: boolean): Promise<void> {
  if (background) {
    const other = await context.newPage();
    backgrounds.set(page, other); await other.bringToFront();
  } else {
    await page.bringToFront(); const other = backgrounds.get(page); backgrounds.delete(page);
    await other?.close();
  }
}

/** Terminate only this test browser's native GPU subprocess to induce actual canvas context loss. */
async function signalLoseGpu({ page }: BrowserCommandContext): Promise<void> {
  const browser = page.context().browser();
  if (!browser) throw new Error("The owned browser is unavailable.");
  const session = await browser.newBrowserCDPSession();
  try {
    const processes = await session.send("SystemInfo.getProcessInfo");
    const gpu = processes.processInfo.find(info => info.type.toLowerCase() === "gpu");
    if (!gpu || !Number.isInteger(gpu.id) || gpu.id <= 1) throw new Error("No exclusively owned GPU subprocess exists.");
    process.kill(gpu.id, "SIGKILL");
  } finally { await session.detach(); }
}

/** Send a real keyboard action to this test page, including native fullscreen exit. */
async function signalKey({ page }: BrowserCommandContext, key: "Escape" | "Tab" | "Enter" | "Home" | "End" | "ArrowRight"): Promise<void> {
  await page.keyboard.press(key);
}

/** Node-owned commands operate only on the current test page and its temporary background tab. */
export const signalVisualBrowserCommands = { signalReducedMotion, signalBackground, signalLoseGpu, signalKey };

declare module "vitest/browser" {
  interface BrowserCommands {
    signalReducedMotion(reduce: boolean): Promise<void>;
    signalBackground(background: boolean): Promise<void>;
    signalLoseGpu(): Promise<void>;
    signalKey(key: "Escape" | "Tab" | "Enter" | "Home" | "End" | "ArrowRight"): Promise<void>;
  }
}
