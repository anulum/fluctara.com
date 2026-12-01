// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-browser user sovereignty journey

import { expect, test, type Route } from "@playwright/test";

const user = { id: "sovereignty-e2e", email: "owner@fluctara.test", display_name: "Owner" };

async function json(route: Route, value: unknown, status = 200) {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
}

test.describe("privacy sovereignty", () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "one production Chromium evidence run");
  });

  test("owner inspects, corrects, deletes, exports, and receives bounded erasure truth", async ({
    page,
  }) => {
    await page.addInitScript((cachedUser) => {
      window.localStorage.setItem("fluctara_user", JSON.stringify(cachedUser));
    }, user);

    let profileRevision = 1;
    let profileValue = "avoid";
    let contextPresent = true;
    const sovereignty = () => ({
      schema_version: "fluctara.user-sovereignty.v1",
      body_and_sensory_profile: {
        profile_id: "profile-e2e",
        current_revision: profileRevision,
        revisions: [
          {
            profile_id: "profile-e2e",
            revision: profileRevision,
            schema_version: "fluctara.body-sensory-profile.v1",
            notice_version: "2026-08-11.1",
            purpose_id: "PUR-PERSONALISE",
            fields: [
              {
                field_id: "FLD-AUD-BINAURAL",
                path: "auditory.binaural_tolerance",
                state: "value",
                value: profileValue,
                provenance: "self_report",
                measurement_method: null,
                confidence: "declared",
                effective_at: "2026-08-11T10:00:00Z",
                expires_at: "2026-09-10T10:00:00Z",
                correction_of_revision: profileRevision > 1 ? 1 : null,
                category: "auditory",
                explanation: "Controls the reviewed binaural presentation preference.",
                minimisation: "One bounded enum is retained.",
                allowed_values: ["avoid", "low", "medium"],
                max_freshness_hours: 720,
              },
            ],
            created_at: "2026-08-11T10:00:00Z",
            previous_digest: null,
            digest: "a".repeat(64),
          },
        ],
      },
      context_profile: {
        context_id: "context-e2e",
        current_revision: 1,
        events: [],
        snapshot: {
          context_id: "context-e2e",
          revision: 1,
          as_of: "2026-08-11T10:00:00Z",
          fields: contextPresent
            ? [
                {
                  field_id: "CTX-ACTIVITY",
                  path: "context.activity",
                  purpose_id: "PUR-PERSONALISE",
                  state: "value",
                  value: "resting",
                  source: "self_report",
                  quality: "declared",
                  observed_at: "2026-08-11T10:00:00Z",
                  expires_at: "2026-08-11T10:30:00Z",
                  uncertainty: 0.1,
                  method: null,
                  frame_id: null,
                  explanation: "Short-lived activity used for readiness inputs.",
                  required_for_readiness: true,
                },
              ]
            : [],
          missing_field_ids: contextPresent ? [] : ["CTX-ACTIVITY"],
          expired_field_ids: [],
        },
      },
      field_deletion_tombstones: contextPresent
        ? []
        : [
            {
              tombstone_id: "context-field-e2e",
              domain: "context_profile",
              field_ids: ["CTX-ACTIVITY"],
              redacted_records: 1,
              previous_revision: 1,
              resulting_revision: 2,
              prior_digest: "b".repeat(64),
              resulting_digest: "c".repeat(64),
              created_at: "2026-08-11T10:05:00Z",
            },
          ],
      consent_decisions: [],
      derived_data_lineage: [],
      deletion_boundaries: [
        {
          surface: "backups",
          effect: "Backups are not rewritten in place; a restore tombstone prevents reintroduction.",
        },
        {
          surface: "downloaded_or_external_copies",
          effect: "Already downloaded copies require separate deletion or expiry evidence.",
        },
      ],
    });

    await page.route("**/api/v1/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.pathname === "/api/v1/auth/me") return json(route, user);
      if (url.pathname === "/api/v1/privacy/registry") {
        return json(route, {
          schema_version: "fluctara.rights.registry_projection.v1",
          purpose_registry_version: "2026-08-11.1",
          retention_registry_version: "2026-08-11.1",
          manifest_version: "2026-08-11.1",
          purposes: [],
          retention_profiles: [],
        });
      }
      if (url.pathname === "/api/v1/privacy/consent") return json(route, []);
      if (url.pathname === "/api/v1/privacy/sovereignty" && request.method() === "GET") {
        return json(route, sovereignty());
      }
      if (url.pathname === "/api/v1/body-profile/revisions") {
        const body = request.postDataJSON();
        expect(body.expected_revision).toBe(1);
        expect(body.fields[0]).toMatchObject({
          field_id: "FLD-AUD-BINAURAL",
          value: "low",
          correction_of_revision: 1,
        });
        profileRevision = 2;
        profileValue = "low";
        return json(route, { ...sovereignty().body_and_sensory_profile.revisions[0] }, 201);
      }
      if (url.pathname.endsWith("/field-deletions")) {
        const body = request.postDataJSON();
        expect(body).toMatchObject({
          domain: "context_profile",
          expected_revision: 1,
          field_ids: ["CTX-ACTIVITY"],
        });
        contextPresent = false;
        return json(route, {
          deletion: { tombstone_id: "context-field-e2e", revision: 2 },
          compiler_reset: {
            required: true,
            consequence: "Earlier compiler requests are stale and must be rebuilt.",
          },
        });
      }
      if (url.pathname.endsWith("/sovereignty/export")) {
        const human = url.searchParams.get("format") === "human";
        return route.fulfill({
          status: 200,
          contentType: human ? "text/plain" : "application/json",
          body: human ? "FLUCTARA PERSONAL DATA EXPORT\nCMP-ORM" : JSON.stringify(sovereignty()),
        });
      }
      if (url.pathname === "/api/v1/privacy/data" && request.method() === "DELETE") {
        return json(route, {
          job: { job_id: "erase-e2e", operation: "erasure", status: "completed" },
          receipt: {
            status: "completed",
            receipt_digest: "d".repeat(64),
            components: [
              {
                component_id: "CMP-ORM",
                component_status: "completed",
                action_code: "orm.erased",
                record_count: 4,
              },
              {
                component_id: "CMP-BACKUP",
                component_status: "delayed",
                action_code: "backup.tombstone_recorded",
                record_count: 1,
              },
            ],
          },
          artifacts: {},
        });
      }
      return json(route, { detail: "Not found" }, 404);
    });

    await page.goto("/privacy");
    await expect(page.getByRole("heading", { name: "Your profile and context data" })).toBeVisible();
    await expect(page.getByText("Controls the reviewed binaural presentation preference.")).toBeVisible();
    await expect(page.getByText(/source self_report/).first()).toBeVisible();

    await page.getByLabel("Correct FLD-AUD-BINAURAL").selectOption("low");
    await page.getByRole("button", { name: "Save correction" }).click();
    await expect(page.getByText("low", { exact: true }).first()).toBeVisible();

    const contextCard = page.locator("article").filter({
      has: page.getByRole("heading", { name: "context.activity" }),
    });
    await contextCard.getByRole("button", { name: "Delete this field" }).click();
    await page.getByText("Deletion evidence", { exact: true }).click();
    await expect(page.getByText(/context_profile: CTX-ACTIVITY/)).toBeVisible();

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download readable text" }).click();
    expect((await download).suggestedFilename()).toBe("fluctara-personal-data.txt");

    await page.getByLabel(/Type DELETE MY ACCOUNT/).fill("DELETE MY ACCOUNT");
    await page.getByRole("button", { name: "Delete account from active stores" }).click();
    await expect(page.getByText(/CMP-ORM: completed/)).toBeVisible();
    await expect(page.getByText(/CMP-BACKUP: delayed/)).toBeVisible();
    await expect(page.getByText(/backups and external copies have separate boundaries/i)).toBeVisible();
    await expect(page.getByText(/deleted everywhere/i)).toHaveCount(0);
  });

  test("resumes a partial account deletion across a full browser reload after /auth/me closes at 401", async ({
    page,
  }) => {
    await page.addInitScript((cachedUser) => {
      if (!window.sessionStorage.getItem("fluctara.privacy-pending-erasure.v1")) {
        window.localStorage.setItem("fluctara_user", JSON.stringify(cachedUser));
      }
    }, user);

    let authClosed = false;
    let logoutCalls = 0;
    const seenKeys: string[] = [];

    await page.route("**/api/v1/auth/me", async (route) => {
      if (authClosed) {
        await json(route, { detail: "Not authenticated" }, 401);
        return;
      }
      await json(route, user);
    });
    await page.route("**/api/v1/auth/refresh", async (route) => {
      await json(route, { detail: "Not authenticated" }, 401);
    });
    await page.route("**/api/v1/auth/logout", async (route) => {
      logoutCalls += 1;
      await json(route, { status: "logged_out" });
    });
    await page.route("**/api/v1/privacy/choices", async (route) => {
      await json(route, { choices: [] });
    });
    await page.route("**/api/v1/privacy/sovereignty", async (route) => {
      await json(route, {
        schema_version: "fluctara.user-sovereignty.v1",
        body_and_sensory_profile: null,
        context_profile: null,
        field_deletion_tombstones: [],
        consent_decisions: [],
        derived_data_lineage: [],
        deletion_boundaries: [],
      });
    });
    await page.route("**/api/v1/privacy/data*", async (route) => {
      if (route.request().method() !== "DELETE") {
        await json(route, { detail: "Method not allowed" }, 405);
        return;
      }
      const key = new URL(route.request().url()).searchParams.get("idempotency_key") ?? "";
      seenKeys.push(key);
      if (seenKeys.length === 1) {
        authClosed = true;
        await json(route, {
          job: { job_id: "job-e2e-partial", operation: "erasure", status: "partial" },
          receipt: {
            status: "partial",
            receipt_digest: "a".repeat(64),
            components: [
              { component_id: "CMP-AUTH", component_status: "completed", action_code: "auth.erased", record_count: 1 },
              { component_id: "CMP-BILLING", component_status: "failed", action_code: "billing.unavailable", record_count: 0 },
            ],
          },
          artifacts: {},
        });
        return;
      }
      await json(route, {
        job: { job_id: "job-e2e-partial", operation: "erasure", status: "completed" },
        receipt: {
          status: "completed",
          receipt_digest: "b".repeat(64),
          components: [
            { component_id: "CMP-AUTH", component_status: "completed", action_code: "auth.erased", record_count: 1 },
            { component_id: "CMP-BILLING", component_status: "retained", action_code: "billing.grant_retained", record_count: 1 },
          ],
        },
        artifacts: {},
      });
    });

    await page.goto("/privacy");
    await page.getByLabel(/Type.*DELETE MY ACCOUNT/i).fill("DELETE MY ACCOUNT");
    await page.getByRole("button", { name: "Delete account from active stores" }).click();

    await expect(page.getByText("Receipt status: partial")).toBeVisible();
    expect(logoutCalls).toBe(0);
    expect(seenKeys).toHaveLength(1);
    expect(seenKeys[0]).toBeTruthy();

    // Full browser reload after CMP-AUTH already closed /api/v1/auth/me (401).
    await page.reload();
    await expect(page).toHaveURL(/\/privacy\/?$/);
    await expect(page.getByRole("heading", { name: "Resume incomplete account deletion" })).toBeVisible();

    await page.getByRole("button", { name: "Retry incomplete deletion" }).click();
    await expect(page.getByText("Receipt status: completed")).toBeVisible();
    expect(seenKeys).toEqual([seenKeys[0], seenKeys[0]]);
    expect(logoutCalls).toBe(1);
    expect(
      await page.evaluate(() => window.sessionStorage.getItem("fluctara.privacy-pending-erasure.v1")),
    ).toBeNull();
  });
});