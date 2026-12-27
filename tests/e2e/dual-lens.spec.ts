// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-Chromium E2E for Dual Presentation Lens, reviewed EvidencePill, Web Audio, and mandatory logout

import { expect, test, type Page, type Route } from "@playwright/test";

const LIVE_MODE = process.env.DUAL_LENS_LIVE_MODE === "1";
const USER = { id: "lens-e2e", email: "lens@fluctara.test", display_name: "Listener" };

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}

async function installMockUser(page: Page) {
  await page.addInitScript((u) => {
    window.localStorage.setItem("fluctara_user", JSON.stringify(u));
    window.localStorage.removeItem("fluctara_presentation_lens");
  }, USER);
}

test("switches Contemplative <-> Instrumentation over live Web Audio with reviewed claim disclosure and mandatory logout cleanup", async ({
  page,
}) => {
  let savedLens: "contemplative" | "instrumentation" = "contemplative";
  let signedOut = false;
  const profileWrites: string[] = [];

  if (!LIVE_MODE) {
    await installMockUser(page);
    await page.route("**/api/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.pathname === "/api/v1/auth/me") {
        return signedOut ? json(route, { detail: "Not authenticated" }, 401) : json(route, USER);
      }
      if (url.pathname === "/api/v1/auth/logout") {
        signedOut = true;
        return json(route, { status: "logged_out" });
      }
      if (url.pathname === "/api/v1/i18n/profiles") {
        if (signedOut) return json(route, { detail: "Not authenticated" }, 401);
        if (req.method() === "POST") {
          const payload = JSON.parse(req.postData() || "{}") as {
            settings?: { presentation_lens?: "contemplative" | "instrumentation" };
          };
          if (payload.settings?.presentation_lens) {
            savedLens = payload.settings.presentation_lens;
            profileWrites.push(savedLens);
          }
          return json(route, { presentation_lens: savedLens });
        }
        return json(route, { settings: { presentation_lens: savedLens } });
      }
      if (url.pathname === "/api/v1/claims/disclosures") {
        return json(route, {
          schema: "fluctara.claim-disclosures.v1",
          items: [
            {
              claim_id: "clm-cl-e2e",
              revision: 2,
              origin: "evidence_review",
              stage: "exploratory",
              disposition: "active",
              expired: false,
              active_for_disclosure: true,
              evidence_class: "contested_research",
              evidence_label: "Contested research",
              source: {
                source_id: "server_macro",
                source_version: "1.0",
                source_sha256: "sha256:" + "a".repeat(64),
              },
              evidence: [],
              expires_at: "2099-01-01T00:00:00Z",
            },
          ],
        });
      }
      if (url.pathname === "/api/v1/billing/entitlements") {
        return json(route, { tier: "pro", active: true, features: ["closedloop"] });
      }
      return json(route, {});
    });
  }

  await page.addInitScript((liveMode: boolean) => {
    const w = window as unknown as {
      __fluctaraAppAudioContexts?: AudioContext[];
      AudioContext: typeof AudioContext;
      WebSocket: typeof WebSocket;
    };
    w.__fluctaraAppAudioContexts = [];
    const NativeAudioContext = w.AudioContext;
    if (typeof NativeAudioContext === "function") {
      class ObservedAudioContext extends NativeAudioContext {
        constructor(options?: AudioContextOptions) {
          super(options);
          w.__fluctaraAppAudioContexts?.push(this);
        }
      }
      w.AudioContext = ObservedAudioContext as unknown as typeof AudioContext;
    }
    if (!liveMode) {
      const NativeWS = w.WebSocket;
      class StubClosedLoopWS {
        static readonly CONNECTING = 0;
        static readonly OPEN = 1;
        static readonly CLOSING = 2;
        static readonly CLOSED = 3;
        readyState = 0;
        onopen: (() => void) | null = null;
        onmessage: ((ev: MessageEvent) => void) | null = null;
        onerror: (() => void) | null = null;
        onclose: (() => void) | null = null;
        constructor(url: string) {
          if (!String(url).includes("/ws/closedloop")) {
            return new NativeWS(url) as unknown as StubClosedLoopWS;
          }
          setTimeout(() => {
            if (this.readyState === 0) {
              this.readyState = 1;
              this.onopen?.();
            }
          }, 15);
        }
        send(data: string) {
          try {
            const msg = JSON.parse(data) as { action?: string };
            if (msg.action === "demo_ingest") {
              this.onmessage?.({
                data: JSON.stringify({ type: "frequency_update", target_hz: 10.2 }),
              } as MessageEvent);
            }
          } catch {}
        }
        close() {
          this.readyState = 3;
          this.onclose?.();
        }
      }
      w.WebSocket = StubClosedLoopWS as unknown as typeof WebSocket;
    }
  }, LIVE_MODE);

  await page.goto("/closedloop/");
  await expect(page.getByRole("heading", { name: "Closed-loop biofeedback" })).toBeVisible();
  // A cross-origin isolated page defaults to the local engine; this journey is the server macro's.
  await page.getByRole("button", { name: "Server macro" }).click();

  // EvidencePill is bound to reviewed claim metadata, never hidden in either lens
  const evidenceBadge = page.locator("[data-evidence]").first();
  await expect(evidenceBadge).toBeVisible();
  if (!LIVE_MODE) {
    await expect(evidenceBadge).toHaveText("Contested research · rev 2");
  }
  await expect(page.getByTestId("closedloop-instrumentation-panel")).toHaveCount(0);

  // Start REAL application closed-loop playback (no standalone test oscillator) and track the app's AudioContext.
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page.getByRole("button", { name: "Stop session" })).toBeVisible();

  const beforeSwitch = await page.evaluate(async () => {
    const w = window as unknown as { __fluctaraAppAudioContexts?: AudioContext[] };
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      const active = (w.__fluctaraAppAudioContexts ?? []).find((c) => c.state === "running");
      if (active) {
        await new Promise((r) => setTimeout(r, 80));
        return { count: (w.__fluctaraAppAudioContexts ?? []).length, time: active.currentTime, state: active.state };
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    return { count: (w.__fluctaraAppAudioContexts ?? []).length, time: -1, state: "missing" };
  });
  expect(beforeSwitch.count).toBeGreaterThanOrEqual(1);
  expect(beforeSwitch.state).toBe("running");
  expect(beforeSwitch.time).toBeGreaterThan(0);

  // Switch to Instrumentation: lab panel renders with unconflated labels while the SAME app AudioContext continues
  await page.getByRole("radio", { name: "Instrumentation" }).click();
  const panel = page.getByTestId("closedloop-instrumentation-panel");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Configured route");
  await expect(panel).toContainText("Measured latency");
  await expect(panel).toContainText("Route eligibility");
  await expect(panel).toContainText("Sensor trust gate");
  await expect(panel).toContainText("Sensor quality");
  await expect(panel).toContainText("SNR");
  await expect(evidenceBadge).toBeVisible();

  const duringInstrumentation = await page.evaluate(async () => {
    const w = window as unknown as { __fluctaraAppAudioContexts?: AudioContext[] };
    const active = (w.__fluctaraAppAudioContexts ?? []).find((c) => c.state === "running");
    await new Promise((r) => setTimeout(r, 80));
    return {
      count: (w.__fluctaraAppAudioContexts ?? []).length,
      time: active?.currentTime ?? -1,
      state: active?.state ?? "missing",
    };
  });
  expect(duringInstrumentation.count).toBe(beforeSwitch.count);
  expect(duringInstrumentation.state).toBe("running");
  expect(duringInstrumentation.time).toBeGreaterThan(beforeSwitch.time);

  // Switch back to Contemplative while the SAME app playback keeps advancing without restart
  await page.getByRole("radio", { name: "Contemplative" }).click();
  await expect(page.getByTestId("closedloop-instrumentation-panel")).toHaveCount(0);
  await expect(evidenceBadge).toBeVisible();

  const backToContemplative = await page.evaluate(async () => {
    const w = window as unknown as { __fluctaraAppAudioContexts?: AudioContext[] };
    const active = (w.__fluctaraAppAudioContexts ?? []).find((c) => c.state === "running");
    await new Promise((r) => setTimeout(r, 80));
    return {
      count: (w.__fluctaraAppAudioContexts ?? []).length,
      time: active?.currentTime ?? -1,
      state: active?.state ?? "missing",
    };
  });
  expect(backToContemplative.count).toBe(beforeSwitch.count);
  expect(backToContemplative.state).toBe("running");
  expect(backToContemplative.time).toBeGreaterThan(duringInstrumentation.time);

  // Stop the real app session before reload verification
  await page.getByRole("button", { name: "Stop session" }).click();
  await expect(page.getByRole("button", { name: "Start session" })).toBeVisible();

  // Switch to Instrumentation, verify persistence across reload, then back to Contemplative
  await page.getByRole("radio", { name: "Instrumentation" }).click();
  if (!LIVE_MODE) {
    await expect.poll(() => profileWrites.at(-1)).toBe("instrumentation");
  }
  await page.reload();
  await expect(page.getByTestId("closedloop-instrumentation-panel")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Instrumentation" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByRole("radio", { name: "Contemplative" }).click();
  await expect(page.getByTestId("closedloop-instrumentation-panel")).toHaveCount(0);
  await expect(page.locator("[data-evidence]").first()).toBeVisible();

  // Switch to Instrumentation once more, then exercise MANDATORY sign-out cleanup!
  await page.getByRole("radio", { name: "Instrumentation" }).click();
  await expect.poll(() =>
    page.evaluate(() => window.localStorage.getItem("fluctara_presentation_lens")),
  ).toBe("instrumentation");

  const signOutBtn = page.getByRole("button", { name: /Sign out/i });
  await expect(signOutBtn).toBeVisible();
  await signOutBtn.click();
  await expect(page).toHaveURL(/\/login\/?$/);
  await expect.poll(() =>
    page.evaluate(() => window.localStorage.getItem("fluctara_presentation_lens")),
  ).toBeNull();
});
