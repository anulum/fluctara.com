// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-browser consumer output adaptation and voluntary feedback
import { expect, test, type Page, type Route } from "@playwright/test";

const owner = { id: "output-owner", email: "output@fluctara.test", display_name: "Output owner" };

async function json(route: Route, value: unknown, status = 200) {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
}

async function installOutputApi(page: Page) {
  let profileRevision = 0;
  let feedbackRevision = 0;
  const observations: Array<Record<string, unknown>> = [];
  await page.addInitScript((cachedOwner) => {
    window.localStorage.setItem("fluctara_user", JSON.stringify(cachedOwner));
  }, owner);
  await page.route("https://api.fluctara.com/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/auth/me") return json(route, owner);
    if (path === "/api/v1/devices/catalog") return json(route, { devices: [] });
    if (path === "/api/v1/devices/status") return json(route, { connections: {} });
    if (path === "/api/v1/devices/data") {
      return json(route, { timestamp: null, eeg_channels: null });
    }
    if (
      path === "/api/v1/capabilities/consumer-output/profiles" &&
      request.method() === "POST"
    ) {
      const observation = request.postDataJSON() as Record<string, unknown>;
      observations.push(observation);
      profileRevision += 1;
      return json(route, {
        schema_version: "fluctara.consumer-output-profile.v1",
        profile_id: "output.browser-e2e",
        revision: profileRevision,
        observation,
        adaptation_state: "conservative",
        playback_allowed: true,
        binaural_eligible: false,
        render_sample_rate_hz: 44100,
        render_bit_depth: 16,
        render_channel_count: 2,
        reason_codes: ["permission.prompt_required"],
        retest_after_ms: Date.now() + 300000,
        physical_output_unverified: true,
        user_amplification_uncontrolled: true,
      });
    }
    if (path === "/api/v1/capabilities/consumer-output/feedback") {
      feedbackRevision = 1;
      return json(route, {
        feedback_id: "feedback.browser-e2e",
        current_revision: feedbackRevision,
        revisions: [{ revision: 1, corrected_at_ms: Date.now(), feedback: request.postDataJSON() }],
      });
    }
    if (path.endsWith("/corrections")) {
      feedbackRevision += 1;
      return json(route, {
        feedback_id: "feedback.browser-e2e",
        current_revision: feedbackRevision,
        revisions: [],
      });
    }
    if (path.endsWith("/feedback.browser-e2e") && request.method() === "DELETE") {
      return json(route, {
        feedback_id: "feedback.browser-e2e",
        deleted: true,
        deleted_revision: feedbackRevision,
        deleted_at_ms: Date.now(),
      });
    }
    return json(route, { detail: "Not found" }, 404);
  });
  return observations;
}

test.describe("consumer output compatibility", () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one production Chromium evidence run");
  });

  test("retests arbitrary routes and manages voluntary adverse feedback", async ({ page }) => {
    const observations = await installOutputApi(page);
    await page.goto("/devices");
    await expect(page.getByRole("heading", { name: "Consumer audio output" })).toBeVisible();
    await expect(page.getByText(/Status:/)).toContainText("conservative");
    await expect(page.getByText(/cannot control your amplifier/)).toBeVisible();
    expect(JSON.stringify(observations[0])).not.toContain("deviceId");
    expect(JSON.stringify(observations[0])).not.toContain("label");

    await page.getByLabel("Output route").selectOption("other");
    await expect(page.getByText(/profile output.browser-e2e revision 2/)).toBeVisible();
    expect(observations.at(-1)).toMatchObject({
      route_kind: "other",
      route_kind_authority: "user_reported",
    });

    await page.getByLabel("Compatibility result").selectOption("adverse");
    await page.getByLabel("Compatibility notes").fill("Stopped playback after audible crackle");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Submit feedback" }).click();
    await expect(page.getByRole("region", { name: "Consumer audio output" }).getByRole("status")).toContainText("Saved revision 1");

    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Save correction" }).click();
    await expect(page.getByRole("region", { name: "Consumer audio output" }).getByRole("status")).toContainText("Saved revision 2");
    await page.getByRole("button", { name: "Delete my report" }).click();
    await expect(page.getByRole("button", { name: "Submit feedback" })).toBeVisible();
  });
});
