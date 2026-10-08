// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Observe real listening responses without replacing or delaying them
import type { BrowserCommandContext } from "vitest/node";

const admissions = new WeakMap<BrowserCommandContext["page"], Promise<number>>();

/** Subscribe before the real click; use the existing five-second browser action budget. */
async function watchRoutingAdmission({ page }: BrowserCommandContext): Promise<void> {
  const pending = page.waitForResponse(response => response.request().method() === "POST" &&
    new URL(response.url()).pathname === "/api/v1/membership/listening/admissions", { timeout: 5000 })
    .then(response => response.status());
  // Attach a handler immediately; the caller still receives the actual rejection.
  void pending.catch(() => undefined);
  admissions.set(page, pending);
}

/** Await the actual API response before asserting the resulting native transport state. */
async function waitRoutingAdmission({ page }: BrowserCommandContext): Promise<number> {
  const pending = admissions.get(page);
  if (!pending) throw new Error("Subscribe to the actual routing admission before clicking Play.");
  try { return await pending; }
  finally { admissions.delete(page); }
}

/** Response observation leaves authentication, cookies and successful payloads untouched. */
export const routingBrowserCommands = { watchRoutingAdmission, waitRoutingAdmission };

declare module "vitest/browser" {
  interface BrowserCommands {
    watchRoutingAdmission(): Promise<void>;
    waitRoutingAdmission(): Promise<number>;
  }
}
