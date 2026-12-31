// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Governed COOP/COEP local-WASM start, persistent live cymatics follow, and Discovery honesty E2E

import { expect, test, type Page, type Route } from "@playwright/test";

const USER = { id: "u-cl", email: "closedloop@example.com", display_name: "ClosedLoop Tester" };
// Valid 1x1 opaque PNG for mocked /api/v1/cymatics/render responses in offline browser tests.
const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC";

function json(route: Route, value: unknown, status = 200) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
}

async function installUser(page: Page) {
  await page.addInitScript((cached) => {
    window.localStorage.setItem("fluctara_user", JSON.stringify(cached));
  }, USER);
}

test.describe("governed COOP/COEP local-WASM closed-loop, persistent live cymatics, and discovery validation", () => {
  test("reaches crossOriginIsolated from governed release headers, starts local WASM with zero /ws/closedloop, follows live analyser on /cymatics, and validates Discovery inputs", async ({
    page,
  }) => {
    await installUser(page);

    const wasmStatuses: number[] = [];
    const closedLoopWsUrls: string[] = [];
    const reproducibilityPayloads: Array<{ evs_scores?: number[] }> = [];

    page.on("response", (res) => {
      // The build serves the slim worklet module under its content hash (`fluctara_worklet_wasm_bg.<hash>.wasm`).
      if (/\/fluctara_worklet_wasm_bg(\.[0-9a-f]+)?\.wasm$/.test(new URL(res.url()).pathname)) {
        wasmStatuses.push(res.status());
      }
    });
    page.on("websocket", (ws) => {
      if (ws.url().includes("/ws/closedloop")) {
        closedLoopWsUrls.push(ws.url());
      }
    });

    await page.route("**/api/v1/**", async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path === "/api/v1/auth/me") return json(route, USER);
      if (path === "/api/v1/discovery/insights") return json(route, { insights: [] });
      if (path === "/api/v1/discovery/dose") {
        return json(route, { session_count: 0, cumulative_dose: 0, current_response: null });
      }
      if (path === "/api/v1/discovery/dose/prior-timing") {
        return json(route, {
          population_prior_next_session_interval_hours: null,
          basis: "population_prior",
          uncertainty: "wide",
          personal_parameter_fit_available: false,
          claim_boundary: "Scheduling hypothesis only; not a personalised optimum",
        });
      }
      if (path === "/api/v1/discovery/washout/remaining") {
        return json(route, { effect_remaining: 0 });
      }
      if (path === "/api/v1/discovery/reproducibility") {
        const body = JSON.parse(req.postData() ?? "{}") as { evs_scores?: number[] };
        reproducibilityPayloads.push(body);
        return json(route, { coefficient: 0.92, level: "high", should_rotate: false });
      }
      if (path === "/api/v1/cymatics/saved") {
        return json(route, { presets: [] });
      }
      if (path === "/api/v1/cymatics/peak") {
        return json(route, { peak_hz: 200.0, peak_magnitude: 0.5 });
      }
      if (path === "/api/v1/cymatics/render") {
        return route.fulfill({
          status: 200,
          contentType: "image/png",
          body: Buffer.from(TINY_PNG_B64, "base64"),
        });
      }
      if (path.startsWith("/api/v1/progress") || path.startsWith("/api/v1/analytics")) {
        return json(route, { sessions: [], total_sessions: 0, total_minutes: 0 });
      }
      return json(route, { detail: "Not found" }, 404);
    });

    // 1. Governed static-export-server headers deliver COOP + COEP + CORP natively
    const response = await page.goto("/closedloop", { waitUntil: "networkidle" });
    expect(response?.headers()["cross-origin-opener-policy"]).toBe("same-origin");
    expect(response?.headers()["cross-origin-embedder-policy"]).toBe("require-corp");
    expect(response?.headers()["cross-origin-resource-policy"]).toBe("same-origin");

    const isolated = await page.evaluate(() => globalThis.crossOriginIsolated === true);
    expect(isolated).toBe(true);

    // 2. The local RSA default distinguishes total delay from loopback qualification.
    await expect(page.getByRole("button", { name: "0.1 Hz RSA" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: "Server macro" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(
      page.getByText(/Local WebAssembly AudioWorklet default \(cross-origin isolated\)/),
    ).toBeVisible();
    const notice = page.getByText(/require a measured wired audio route/i);
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(/sensor and audio delays together.*at most 40 ms/i);
    await expect(notice).toContainText(/loopback.*under 40 ms/i);
    const route = page.getByRole("combobox", { name: "Audio output route" });
    await expect(route).toBeVisible();
    await expect(route.locator("option:checked")).toHaveText("Wired / USB headphones");
    await expect(route.locator('option[value="bluetooth_a2dp"]')).toContainText("no Tier-1");
    await page.getByRole("radio", { name: "Instrumentation" }).click();
    const panel = page.getByTestId("closedloop-instrumentation-panel");
    const delay = panel.locator("div").filter({ hasText: "Measured latency" }).locator("dd");
    await expect(delay).toHaveText("Unmeasured");
    await route.selectOption("high_latency_wired");
    await expect(panel).toContainText("65.0 ms (configured preset)");
    await expect(delay).toHaveText("Unmeasured");
    await route.selectOption("wired");
    await page.getByRole("radio", { name: "Contemplative" }).click();
    await expect(page.getByRole("button", { name: "Connect WebSerial sensor" })).toBeVisible();

    // 3. Start local WASM session: fetches shipped WASM 200, opens ZERO /ws/closedloop sockets,
    //    and publishes BOTH the persistent bar AND the Live cymatics link!
    await page.getByRole("button", { name: "Start session" }).click();
    await expect(page.getByRole("button", { name: "Stop session" })).toBeVisible();
    await expect.poll(() => wasmStatuses.includes(200)).toBe(true);
    expect(closedLoopWsUrls).toHaveLength(0);

    const bar = page.getByRole("region", { name: "Now playing" });
    await expect(bar).toBeVisible();
    await expect(bar.getByText("Closed-loop · 0.1 Hz RSA")).toBeVisible();
    const liveCymaticsLink = bar.getByRole("link", { name: "Live cymatics" });
    await expect(liveCymaticsLink).toBeVisible();

    // 4. Follow Live cymatics link -> navigates to /cymatics WITHOUT dropping closed-loop audio!
    await liveCymaticsLink.click();
    await page.waitForURL("**/cymatics");
    await expect(bar).toBeVisible();
    await expect(bar.getByRole("link", { name: "Open session" })).toHaveAttribute(
      "href",
      "/closedloop",
    );

    const followActive = page.getByRole("checkbox", {
      name: /Follow active session audio \(Closed-loop · 0.1 Hz RSA\)/,
    });
    await expect(followActive).toBeVisible();
    await followActive.check();
    await expect(followActive).toBeChecked();
    await expect(page.getByText("Following active session: Closed-loop · 0.1 Hz RSA")).toBeVisible();

    // 5. Explicit Stop in PersistentAudioShell closes the session and revokes active-session follow
    await bar.getByRole("button", { name: "Stop" }).click();
    await expect(bar).toBeHidden();
    await expect(followActive).toBeHidden();

    // 6. Verify /progress Discovery intelligence refuses blank comma EVS entries with 0 API calls
    await page.goto("/progress", { waitUntil: "networkidle" });
    await expect(page.getByRole("region", { name: "Discovery intelligence" })).toBeVisible();
    const insufficientLabels = page.getByText("Insufficient data");
    await expect(insufficientLabels.first()).toBeVisible();
    expect(await insufficientLabels.count()).toBeGreaterThanOrEqual(3);

    const evsInput = page.getByPlaceholder("e.g. 72, 68, 61");
    await evsInput.fill(",");
    await page.getByRole("button", { name: "Check habituation" }).click();
    await expect(page.getByText(/remove blank comma-separated fields/i)).toBeVisible();
    await expect(page.getByText(/Consistency 0\.00/)).toHaveCount(0);
    expect(reproducibilityPayloads).toHaveLength(0);

    await evsInput.fill("80, ");
    await page.getByRole("button", { name: "Check habituation" }).click();
    expect(reproducibilityPayloads).toHaveLength(0);

    await evsInput.fill("82, 79, 81");
    await page.getByRole("button", { name: "Check habituation" }).click();
    await expect(page.getByText(/Protocol response remains consistent/)).toBeVisible();
    expect(reproducibilityPayloads).toEqual([{ evs_scores: [82, 79, 81] }]);
  });
});
