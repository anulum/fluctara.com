// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser through authenticated real synthetic EDF adapter

import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { expect, test, type Page, type Route } from "@playwright/test";
import { SERVER_START_MS } from "../../config/test/limits";

const backendRoot = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
const testSecret = "bio02-local-browser-only-credential-32bytes";
let backend: ChildProcess | null = null;
let fixtureDir = "";
let backendOrigin = "";

function accessToken(owner: string): string {
  const payload = Buffer.from(JSON.stringify({ sub: owner, exp: Math.floor(Date.now() / 1000) + 3600, typ: "access" })).toString("base64url");
  const signature = createHmac("sha256", testSecret).update(payload).digest("hex");
  return `${payload}.${signature}`;
}

async function freePort(): Promise<number> {
  const listener = createServer();
  await new Promise<void>((resolveReady) => listener.listen(0, "127.0.0.1", resolveReady));
  const address = listener.address();
  if (!address || typeof address === "string") throw new Error("local test port unavailable");
  const port = address.port;
  await new Promise<void>((resolveClosed) => listener.close(() => resolveClosed()));
  return port;
}

test.beforeAll(async () => {
  fixtureDir = mkdtempSync(join(tmpdir(), "fluctara-bio02-e2e-"));
  const port = await freePort();
  backendOrigin = `http://127.0.0.1:${port}`;
  backend = spawn(join(backendRoot, ".venv/bin/python"), [
    "-m", "uvicorn", "fluctara.server:create_app", "--factory", "--host", "127.0.0.1", "--port", String(port),
  ], {
    cwd: backendRoot,
    env: {
      ...process.env,
      FLUCTARA_AUTH_SECRET: testSecret,
      FLUCTARA_DB_URL: `sqlite:///${join(fixtureDir, "app.sqlite")}`,
      FLUCTARA_EVIDENCE_GRAPH_DB_PATH: join(fixtureDir, "graphs.sqlite"),
      FLUCTARA_PRODUCTION: "false",
    },
    stdio: "ignore",
  });
  const token = accessToken("bio02-browser");
  const deadline = Date.now() + SERVER_START_MS;
  while (Date.now() < deadline) {
    if (backend.exitCode !== null) throw new Error("real backend exited before replay test");
    try {
      const response = await fetch(`${backendOrigin}/api/v1/biometrics/observation/replay`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) return;
    } catch { /* Backend has not bound the local port yet. */ }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  throw new Error("real backend did not become ready for replay test");
});

test.afterAll(async () => {
  if (backend && backend.exitCode === null) backend.kill("SIGTERM");
  if (fixtureDir) rmSync(fixtureDir, { recursive: true, force: true });
});

async function owner(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("fluctara_user", JSON.stringify({
      id: "bio02-browser", email: "bio02@example.test", display_name: "Replay owner",
    }));
  });
  await page.route("**/api/v1/**", async (route: Route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/auth/me") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
        id: "bio02-browser", email: "bio02@example.test", display_name: "Replay owner",
      }) });
    }
    if (path === "/api/v1/health-data/observations") {
      return route.fulfill({ status: 200, contentType: "application/json", body: '{"observations":[],"count":0}' });
    }
    if (path === "/api/v1/health-data/consents") {
      return route.fulfill({ status: 200, contentType: "application/json", body: '{"consents":[],"count":0}' });
    }
    if (path === "/api/v1/biometrics/observation/replay") {
      const actual = await page.request.get(`${backendOrigin}${path}`, {
        headers: { Authorization: `Bearer ${accessToken("bio02-browser")}` },
      });
      return route.fulfill({ status: actual.status(), contentType: "application/json", body: await actual.text() });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: '{"detail":"Not found"}' });
  });
}

test("real EDF replay remains explicitly synthetic, exact and removable in the browser", async ({ page }) => {
  await owner(page);
  await page.goto("/biometrics");
  await expect(page.getByText(/Disconnected: no signal trace/)).toBeVisible();
  await expect(page.getByRole("img", { name: /Exact raw samples/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Load synthetic replay" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("img", { name: /Exact raw samples/ })).toBeVisible();
  await expect(page.getByRole("cell", { name: "875" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "-100.0000" })).toBeVisible();
  await expect(page.getByText(/acquisition time unavailable/)).toBeVisible();
  await expect(page.getByText(/Raw EDF-16 values, no/)).toBeVisible();
  await page.getByRole("button", { name: "Disconnect replay" }).click();
  await expect(page.getByRole("img", { name: /Exact raw samples/ })).toHaveCount(0);
  await expect(page.getByText(/Disconnected: no signal trace/)).toBeVisible();
});
