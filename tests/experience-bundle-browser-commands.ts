// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import type { BrowserCommandContext } from "vitest/node";
import type {} from "@vitest/browser-playwright";
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { routeRequests } from "./cymatics-browser-runtime";

/** Remove only the owned disposable browser context's actual authentication cookies. */
async function clearExperienceCookies({ context }: BrowserCommandContext): Promise<void> {
  await context.clearCookies();
}
/** Prepare genuine local commerce/payment/claim transitions in this owned server's SQL. */
async function seedExperiencePurchases({ project }: BrowserCommandContext, owner: string, count: number): Promise<void> {
  const backend = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
  const { stdout } = await promisify(execFile)(resolve(backend, ".venv/bin/python"), ["-B", resolve(backend, "tests/e2e/prepare_experience_purchases.py"), "--state", project.getProvidedContext().experienceDatabaseState, "--owner", owner, "--count", String(count)], { cwd: backend, maxBuffer: 16384 });
  const result: unknown = JSON.parse(stdout);
  if (!result || typeof result !== "object" || !("created" in result) || result.created !== count) throw new Error("Original local purchase preparation was not confirmed");
}
/** Inject only a network failure; successful requests still reach the actual backend unchanged. */
async function failExperienceTransport({ page }: BrowserCommandContext, operation: "capabilities" | "references" | "import" | "export", fail: boolean): Promise<void> {
  const route = `**/api/v1/studio/experience-bundles/${operation}*`;
  await page.unroute(route);
  if (fail) await routeRequests(page, route, request => request.abort("failed"));
}
/** Misroute only a negative save to an unchanged genuine owned-project GET response. */
async function misrouteExperienceSave({ page }: BrowserCommandContext, projectId: string | null): Promise<void> {
  const route = "**/api/v1/studio/experience-bundles/import";
  await page.unroute(route);
  if (projectId !== null) await routeRequests(page, route, async request => {
    const url = new URL(`/api/v1/studio/projects/${encodeURIComponent(projectId)}`, request.request().url());
    const headers = { ...request.request().headers() }; delete headers["content-length"]; delete headers["content-type"];
    const response = await request.fetch({ url: url.href, method: "GET", postData: Buffer.alloc(0), headers });
    await request.fulfill({ response });
  });
}
/** Misroute only a negative export to a different genuine owned file and its real permission. */
async function misrouteExperienceExport({ page }: BrowserCommandContext, operationId: string | null, projection: "private" | "teaching" = "private"): Promise<void> {
  const pattern = "**/api/v1/studio/experience-bundles/export";
  await page.unroute(pattern);
  if (operationId !== null) await routeRequests(page, pattern, async route => {
    const headers = { ...route.request().headers() }; delete headers["content-length"];
    const permission = await route.fetch({ url: new URL(`/api/v1/studio/exports/${operationId}/download-access`, route.request().url()).href, method: "POST", postData: Buffer.alloc(0), headers });
    if (permission.status() !== 200) throw new Error("The alternate original download permission was refused");
    const value: unknown = await permission.json();
    if (!value || typeof value !== "object" || !("ticket" in value) || typeof value.ticket !== "string") throw new Error("The original permission response was unsupported");
    headers["x-fluctara-export-ticket"] = value.ticket;
    const response = await route.fetch({ headers, postData: JSON.stringify({ operation_id: operationId, projection, references: [] }) });
    await route.fulfill({ response });
  });
}
/** Observe the actual mounted workspace while this browser context is genuinely offline. */
async function inspectExperienceOffline({ context, page }: BrowserCommandContext, fileBase64?: string): Promise<{ offline: boolean; saveDisabled: boolean; audioPaused: boolean; errorVisible: boolean }> {
  for (const frame of page.frames()) {
    if (!await frame.getByRole("region", { name: "Local experience workspace", exact: true }).count()) continue;
    await context.setOffline(true);
    try {
      await frame.getByText("Offline; reference revocation cannot be checked here.", { exact: true }).waitFor();
      if (fileBase64 !== undefined) {
        await frame.getByLabel("Experience ZIP file", { exact: true }).setInputFiles({ name: "offline-original.zip", mimeType: "application/zip", buffer: Buffer.from(fileBase64, "base64") });
        await frame.waitForFunction(() => { const input = document.querySelector('input[type="file"]'); return input instanceof HTMLInputElement && !input.disabled; }, undefined);
      }
      return { offline: await frame.evaluate(() => !navigator.onLine), saveDisabled: await frame.getByRole("button", { name: "Verify references and save as a new project" }).isDisabled(), audioPaused: await frame.locator("audio").evaluate(element => element instanceof HTMLAudioElement && element.paused), errorVisible: await frame.getByRole("alert").count() > 0 };
    } finally { await context.setOffline(false); }
  }
  throw new Error("The actual local experience workspace is not mounted");
}
/** Actual browser environment controls; no authentication, file or server response is mocked. */
export const experienceBrowserCommands = { clearExperienceCookies, seedExperiencePurchases, failExperienceTransport, misrouteExperienceSave, misrouteExperienceExport, inspectExperienceOffline };

declare module "vitest/browser" {
  interface BrowserCommands {
    /** Clear this test context's real cookies before verifying independent local-file opening. */
    clearExperienceCookies(): Promise<void>;
    /** Add original isolated purchase transitions for the current synthetic account. */
    seedExperiencePurchases(owner: string, count: number): Promise<void>;
    /** Fail only this owned browser's selected HTTP transport. */
    failExperienceTransport(operation: "capabilities" | "references" | "import" | "export", fail: boolean): Promise<void>;
    /** Return a different real native project only for wrong-operation refusal qualification. */
    misrouteExperienceSave(projectId: string | null): Promise<void>;
    /** Forward a different unchanged real signed original file only for substitution refusal. */
    misrouteExperienceExport(operationId: string | null, projection?: "private" | "teaching"): Promise<void>;
    /** Exercise native offline observation without losing the test runner's control connection. */
    inspectExperienceOffline(fileBase64?: string): Promise<{ offline: boolean; saveDisabled: boolean; audioPaused: boolean; errorVisible: boolean }>;
  }
}
