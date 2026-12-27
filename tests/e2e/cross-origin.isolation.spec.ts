// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Every exported page is cross-origin isolated and loads nothing COEP blocks
import { existsSync, readdirSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join, relative, sep } from "node:path";
import { errors, expect, test, type Page } from "@playwright/test";

const EXPORT_ROOT = join(process.cwd(), "out");
const USER = { id: "u-isolation", email: "isolation@example.com", display_name: "Isolation Probe" };

/**
 * How Chromium, Firefox and WebKit report a subresource that COEP or CORP refused, in a failed
 * request's error text or in a console error. The control test below proves each engine's
 * report matches before any page result is trusted.
 */
const BLOCK_REPORT = /BLOCKED_BY_RESPONSE|_CORP_|_COEP_|Cross-Origin-(Embedder|Resource)-Policy/i;

/** Every page of the static export, as the path a browser requests (`a/b.html` → `/a/b`). */
function exportedPagePaths(): string[] {
  if (!existsSync(EXPORT_ROOT)) {
    throw new Error("out/ is missing: run `pnpm build` before the isolation suite");
  }
  const paths: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".html")) {
        const rel = relative(EXPORT_ROOT, full).split(sep).join("/");
        const route = rel === "index.html" ? "/" : `/${rel.replace(/(\/index)?\.html$/, "")}`;
        paths.push(route);
      }
    }
  };
  walk(EXPORT_ROOT);
  return [...new Set(paths)].sort();
}

/** Collect every COEP or CORP refusal the page reports from now on. */
function watchForBlocks(page: Page): string[] {
  const blocked: string[] = [];
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText ?? "";
    if (BLOCK_REPORT.test(reason)) blocked.push(`${request.url()} — ${reason}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error" && BLOCK_REPORT.test(message.text())) {
      blocked.push(message.text());
    }
  });
  return blocked;
}

/** Wait until the page's own loads settle, at most five seconds; the test goes on with a page that keeps polling. */
async function settle(page: Page): Promise<void> {
  try {
    await page.waitForLoadState("networkidle", { timeout: 5_000 });
  } catch (error) {
    if (!(error instanceof errors.TimeoutError)) throw error;
  }
}

async function isolationState(page: Page) {
  return page.evaluate(() => ({
    isolated: self.crossOriginIsolated,
    sharedArrayBuffer: typeof SharedArrayBuffer === "function",
  }));
}

test.describe("the COEP block detector", () => {
  // Two origins of their own: the page sends COOP/COEP but no CSP, so only COEP can refuse.
  let pageServer: Server;
  let assetServer: Server;
  let pageOrigin = "";
  let assetOrigin = "";

  test.beforeAll(async () => {
    const pixel = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
      "base64",
    );
    assetServer = createServer((request, response) => {
      const headers: Record<string, string> = { "Content-Type": "image/png" };
      if (request.url === "/with-corp.png") headers["Cross-Origin-Resource-Policy"] = "cross-origin";
      response.writeHead(200, headers);
      response.end(pixel);
    });
    pageServer = createServer((_request, response) => {
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
      });
      response.end("<!doctype html><title>control</title><p>control</p>");
    });
    await new Promise<void>((done) => assetServer.listen(0, "127.0.0.1", done));
    await new Promise<void>((done) => pageServer.listen(0, "127.0.0.1", done));
    assetOrigin = `http://127.0.0.1:${(assetServer.address() as AddressInfo).port}`;
    pageOrigin = `http://localhost:${(pageServer.address() as AddressInfo).port}`;
  });

  test.afterAll(async () => {
    await new Promise<void>((done) => pageServer.close(() => done()));
    await new Promise<void>((done) => assetServer.close(() => done()));
  });

  test("reports an image without CORP and passes one that sends it", async ({ page }) => {
    const blocked = watchForBlocks(page);
    await page.goto(`${pageOrigin}/`);
    expect(await isolationState(page)).toEqual({ isolated: true, sharedArrayBuffer: true });
    const outcomes = await page.evaluate(async (origin) => {
      const load = (path: string) =>
        new Promise<string>((resolve) => {
          const image = new Image();
          image.onload = () => resolve("loaded");
          image.onerror = () => resolve("refused");
          image.src = `${origin}${path}`;
          document.body.append(image);
        });
      return { without: await load("/without-corp.png"), with: await load("/with-corp.png") };
    }, assetOrigin);
    expect(outcomes).toEqual({ without: "refused", with: "loaded" });
    await expect.poll(() => blocked.length).toBeGreaterThan(0);
    expect(blocked.every((entry) => !entry.includes("/with-corp.png"))).toBe(true);
  });
});

test.describe("every exported page", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((cached) => {
      window.localStorage.setItem("fluctara_user", JSON.stringify(cached));
    }, USER);
    // The export server has no API; a signed-in probe user lets each page load its own code.
    await page.route("**/api/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/auth/me") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(USER) });
      }
      return route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ detail: "Not Found" }),
      });
    });
  });

  for (const path of exportedPagePaths()) {
    test(`${path} is cross-origin isolated and loads nothing COEP refuses`, async ({ page }) => {
      const blocked = watchForBlocks(page);
      const response = await page.goto(path, { waitUntil: "load" });
      expect(response?.headers()["cross-origin-embedder-policy"]).toBe("require-corp");
      expect(response?.headers()["cross-origin-opener-policy"]).toBe("same-origin");
      await settle(page);
      expect(await isolationState(page)).toEqual({ isolated: true, sharedArrayBuffer: true });
      expect(blocked).toEqual([]);
    });
  }
});
