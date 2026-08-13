// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-browser session history and conservative recovery evidence
import { expect, test, type Page, type Route } from "@playwright/test";

const owner = {
  id: "history-owner",
  email: "history@fluctara.test",
  display_name: "History owner",
};

function history(id: string, version: string) {
  return {
    history_id: id,
    revision: 1,
    data_label: "original",
    programme_id: "programme.focus",
    programme_version: version,
    profile_revision: 3,
    context_revision: 5,
    candidate_id: "candidate.audio",
    device_id: "device.audio",
    capability_revision: 7,
    qualification_id: "qualification.audio",
    qualification_version: 2,
    receipt_id: `receipt.${id}`,
    receipt_status: "complete",
    constraint_sha256: "c".repeat(64),
    ir_sha256: "e".repeat(64),
    compile_at: "2026-08-12T12:00:00Z",
    created_at: "2026-08-12T12:00:01Z",
    updated_at: "2026-08-12T12:00:01Z",
    annotations: [],
    annotation_history: [],
    replay: { eligible: true, reasons: [] },
    association_boundary: "retrospective_association_not_efficacy_proof",
  };
}

async function json(route: Route, value: unknown, status = 200) {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
}

async function installHistoryApi(page: Page) {
  const records = [history("history.1", "1.0.0"), history("history.2", "1.1.0")];
  await page.addInitScript((cachedOwner) => {
    window.localStorage.setItem("fluctara_user", JSON.stringify(cachedOwner));
  }, owner);
  await page.route("https://api.fluctara.com/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/api/v1/auth/me") return json(route, owner);
    if (path === "/api/v1/session-history" && request.method() === "GET") {
      return json(route, { items: records, next_cursor: null });
    }
    if (path === "/api/v1/session-history/compare") {
      return json(route, {
        left_history_id: url.searchParams.get("left"),
        right_history_id: url.searchParams.get("right"),
        differences: [{ field: "programme_version", left: "1.0.0", right: "1.1.0" }],
        shared_annotations: 0,
        conclusion: "comparison_only_no_causal_inference",
      });
    }
    if (path === "/api/v1/session-history/history.1/replay") {
      return json(route, {
        source_history_id: "history.1",
        data_label: "reconstructed",
        exact_match: true,
        execution_started: false,
        result: { programme_id: "programme.focus", programme_version: "1.0.0" },
      });
    }
    if (path === "/api/v1/session-history/history.1" && request.method() === "DELETE") {
      records.splice(0, 1);
      return json(route, {
        history_id: "history.1",
        deleted: true,
        revision: 2,
        deleted_annotations: 0,
        deleted_at: "2026-08-13T08:00:00Z",
        retained_boundaries: ["delivery_receipt"],
      });
    }
    return json(route, { detail: "Not found" }, 404);
  });
}

test.describe("session history", () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one production Chromium evidence run");
  });

  test("keeps originals, comparison and reconstruction epistemically separate", async ({ page }) => {
    await installHistoryApi(page);
    await page.goto("/history");

    await expect(page.getByText("Original record")).toHaveCount(2);
    const selectors = page.getByRole("checkbox", { name: "Select for comparison" });
    await selectors.nth(0).check();
    await selectors.nth(1).check();
    await page.getByRole("button", { name: "Compare two selected records" }).click();
    await expect(page.getByText(/does not show which setting caused an outcome/)).toBeVisible();

    await page.getByRole("button", { name: "Reconstruct safely" }).first().click();
    await expect(page.getByRole("heading", { name: /Reconstructed — not replayed/ })).toBeVisible();
    await expect(page.getByText(/No playback or physical output started/)).toBeVisible();
    await expect(page.locator("audio")).toHaveCount(0);
  });

  test("requires confirmation and explains retention boundaries before deletion", async ({ page }) => {
    await installHistoryApi(page);
    await page.goto("/history");

    await page.getByRole("button", { name: "Delete history" }).first().click();
    await expect(page.getByRole("alertdialog")).toContainText("separate retention controls");
    await page.getByRole("button", { name: "Confirm deletion" }).click();
    await expect(page.getByText("Original record")).toHaveCount(1);
  });
});
