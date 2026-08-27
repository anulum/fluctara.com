// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-browser N-of-1 Experiment Studio workflow
import { expect, test, type Page, type Route } from "@playwright/test";

const owner = {
  id: "experiment-owner",
  email: "experiment@fluctara.test",
  display_name: "Experiment owner",
};

const protocolSha256 = "a".repeat(64);
const snapshot = {
  protocol: {
    study_id: "study.focus",
    title: "My focus comparison",
    authority: "general_self_tracking",
    programme_a: {
      programme_id: "programme.calm",
      version: "1",
      name: "Calm Current",
      content_sha256: "b".repeat(64),
      qualification_id: "qualification.calm",
      qualification_version: 1,
      qualification_sha256: "c".repeat(64),
    },
    programme_b: {
      programme_id: "programme.focus",
      version: "2",
      name: "Focus Field",
      content_sha256: "d".repeat(64),
      qualification_id: "qualification.focus",
      qualification_version: 1,
      qualification_sha256: "e".repeat(64),
    },
    outcome_registry: {
      registry_id: "registry.personal",
      revision: 1,
      primary_outcome_id: "outcome.focus",
      primary_outcome_label: "Focus",
      unit: "{score}",
      direction: "higher_is_better",
    },
    baseline_days: 3,
    period_days: 3,
    washout_days: 1,
    early_measurement_exclusion_days: 0,
    cycles: 4,
    minimum_adherence: 0.8,
    masking: "open_label_self_administered",
    protocol_sha256: protocolSha256,
    schedule: [
      {
        period_index: 0,
        cycle_index: null,
        phase: "baseline",
        condition: "baseline",
        start_day: 0,
        end_day: 3,
        analysis_starts_day: null,
      },
    ],
    created_at: "2026-08-27T17:00:00Z",
  },
  status: "active",
  observations: [],
  events: [],
  stopped_reason: null,
  updated_at: "2026-08-27T17:00:00Z",
};

async function json(route: Route, value: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(value),
  });
}

async function installExperimentApi(page: Page) {
  await page.addInitScript((cachedOwner) => {
    window.localStorage.setItem("fluctara_user", JSON.stringify(cachedOwner));
  }, owner);
  await page.route("https://api.fluctara.com/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/auth/me") return json(route, owner);
    if (path === "/api/v1/programmes") {
      return json(route, [
        { programme_id: "programme.calm", title: "Calm Current" },
        { programme_id: "programme.focus", title: "Focus Field" },
      ]);
    }
    if (path === "/api/v1/programmes/programme.calm/versions") {
      return json(route, [{ ...snapshot.protocol.programme_a, lifecycle: "active" }]);
    }
    if (path === "/api/v1/programmes/programme.focus/versions") {
      return json(route, [{ ...snapshot.protocol.programme_b, lifecycle: "active" }]);
    }
    if (path === "/api/v1/qualification/claims") {
      return json(route, [
        {
          qualification_id: "qualification.calm",
          status: "qualified",
          target: { protocol_id: "programme.calm", protocol_version: "1" },
        },
        {
          qualification_id: "qualification.focus",
          status: "qualified",
          target: { protocol_id: "programme.focus", protocol_version: "2" },
        },
      ]);
    }
    if (path === "/api/v1/outcome-registries") {
      return json(route, [{
        registry_id: "registry.personal",
        revision: 1,
        outcomes: [{ outcome_id: "outcome.focus", label: "Focus", unit: "{score}" }],
        analyses: [{ endpoints: [{ outcome_id: "outcome.focus", purpose: "primary" }] }],
      }]);
    }
    if (path === "/api/v1/self-tracking-studies" && request.method() === "GET") {
      return json(route, []);
    }
    if (path === "/api/v1/self-tracking-studies" && request.method() === "POST") {
      const body = request.postDataJSON() as { limitations_acknowledged: boolean };
      expect(body.limitations_acknowledged).toBe(true);
      return json(route, snapshot, 201);
    }
    if (path.endsWith("/next-assignment")) {
      return json(route, {
        eligible: true,
        period: snapshot.protocol.schedule[0],
        veto_reasons: [],
        safety_checked_at: "2026-08-27T17:01:00Z",
      });
    }
    if (path.endsWith("/analysis")) {
      return json(route, {
        study_id: "study.focus",
        status: "insufficient_data",
        unit: "{score}",
        mean_difference_b_minus_a: null,
        exact_randomization_p_value: null,
        analyzable_cycles: 0,
        carryover_handling: "Washout is prespecified; residual carryover is not estimated.",
        limitations: ["Descriptive only."],
        claim_ceiling: "within_person_descriptive_comparison",
      });
    }
    if (path.endsWith("/periods/0/observation")) return json(route, snapshot);
    if (path.endsWith("/events")) return json(route, snapshot);
    return json(route, { detail: "Not found" }, 404);
  });
}

test.describe("N-of-1 Experiment Studio", () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one production Chromium evidence run");
  });

  test("freezes a qualified design and records its prespecified outcome", async ({ page }) => {
    await installExperimentApi(page);
    await page.goto("/experiments");

    await expect(page.getByRole("heading", { name: "N-of-1 Experiment Studio" })).toBeVisible();
    await expect(page.getByText("Descriptive, not causal")).toBeVisible();
    await page.getByLabel("Study name").fill("My focus comparison");
    await page.getByRole("checkbox", { name: /open-label/ }).check();
    await page.getByRole("button", { name: "Freeze and create study" }).click();

    await expect(page.getByRole("heading", { name: "My focus comparison" })).toBeVisible();
    await expect(page.getByText("Next period: baseline")).toBeVisible();
    await page.getByLabel("Focus ({score})").fill("6.5");
    const observationRequest = page.waitForRequest(
      (request) => request.url().endsWith("/periods/0/observation"),
    );
    await page.getByRole("button", { name: "Freeze period record" }).click();
    const body = (await observationRequest).postDataJSON() as {
      outcome_value: number;
      protocol_sha256: string;
    };
    expect(body).toMatchObject({ outcome_value: 6.5, protocol_sha256: protocolSha256 });
  });
});
