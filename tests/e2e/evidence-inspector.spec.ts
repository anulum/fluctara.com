// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-browser read-only evidence inspector regression

import { expect, test, type Page, type Route } from "@playwright/test";
import { readFileSync } from "node:fs";

const digest = `sha256:${"a".repeat(64)}`;
const nodes = [
  { node_id: "claim-1", kind: "claim_state", version: "v1", status: "withdrawn", unit_ucum: null, source_ref: "claim_state:claim-1@v1", evidence_digest: digest, contract_schema: "fluctara.evidence-graph.v1/EvidenceObject" },
  { node_id: "measure-1", kind: "measure", version: "v1", status: "missing", unit_ucum: "uV", source_ref: "measure:measure-1@v1", evidence_digest: null, contract_schema: "fluctara.evidence-graph.v1/EvidenceObject" },
];
const edges = Array.from({ length: 30 }, (_, index) => ({
  edge_id: `relation-${String(index + 1).padStart(2, "0")}`,
  source_node_id: "measure-1", target_node_id: "claim-1", relation_type: "contradicts_claim",
  source_status: "missing", target_status: "withdrawn",
}));
const projection = {
  schema: "fluctara.evidence-inspection.v1", graph_id: "owned-graph", revision: 2,
  revision_digest: digest, causal_conclusion: "not_inferred", nodes, edges,
  limits: { max_nodes: 256, max_edges: 512 },
};
const delivery = Object.fromEntries(["programme", "compiler", "qualification", "receipt", "observation"].map((stage) =>
  [stage, { availability: stage === "observation" ? "missing" : "present", source_refs: [`${stage}:source-1`], exact_intervals: [], interval_status: "unavailable" }]));
const comparison = {
  schema: "fluctara.evidence-comparison.v1", base_revision: 1, base_revision_digest: digest,
  target_revision: 2, target_revision_digest: digest, current_revision: 2, current_revision_digest: digest,
  causal_conclusion: "not_inferred", inference_status: "unavailable", source_state_basis: "recorded_graph_only",
  delivery, evidence: { supports: [], contradicts: ["claim_state:claim-1"], unavailable: ["claim_state:claim-1"], adverse_events: ["adverse_event:event-1"], outcomes: ["outcome:outcome-1"] },
  objects: [{ source_ref: "programme:private@example.test", base: { kind: "programme", version: "v1", state: "present", digest, recorded_at: "2026-09-19T12:00:00Z", unit_ucum: "Hz", parameter_status: "unavailable", route_ref: null, interval: null }, target: { kind: "programme", version: "v2", state: "present", digest, recorded_at: "2026-09-19T12:00:00Z", unit_ucum: "Hz", parameter_status: "unavailable", route_ref: null, interval: null }, changed_fields: ["version"], old_evidence_transfer: "requires_new_evidence", qualification_implication: "recheck_required" }],
  relations: [{ relation_id: "receipt-supports", base: ["receipt-1", "claim-1", "supports_claim"], target: null }],
};
const sharedComparison = {
  schema: "fluctara.evidence-comparison-export.v1", base_revision: 1, base_revision_digest: digest,
  target_revision: 2, target_revision_digest: digest, current_revision: 2, current_revision_digest: digest,
  causal_conclusion: "not_inferred", inference_status: "unavailable", source_state_basis: "recorded_graph_only",
  delivery: Object.fromEntries(Object.entries(delivery).map(([stage, value]) => [stage, { availability: value.availability, source_count: 1, interval_status: "unavailable" }])),
  evidence: { supports: 0, contradicts: 1, unavailable: 1, adverse_events: 1, outcomes: 1 },
  objects: [{ handle: "object-001", kind: "programme", changed_fields: ["version"], base_state: "present", target_state: "present", base_digest: digest, target_digest: digest, old_evidence_transfer: "requires_new_evidence", qualification_implication: "recheck_required" }],
  changed_relation_count: 1,
};

async function json(route: Route, value: unknown, status = 200): Promise<void> {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
}

async function installOwner(page: Page, options: { stale?: boolean; staleComparison?: boolean } = {}): Promise<string[]> {
  const writes: string[] = [];
  // An existing owner already has an account time zone. Keep all writes observable
  // while isolating this read-only journey from the first-login preference bootstrap.
  const owner = {
    id: "map01-e2e", email: "map01@example.test", display_name: "MAP01",
    preferences: { time_zone: "UTC" },
  };
  await page.addInitScript((user) => {
    localStorage.setItem("fluctara_user", JSON.stringify(user));
  }, owner);
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (route.request().method() !== "GET") writes.push(`${route.request().method()} ${path}`);
    if (path === "/api/v1/auth/me") return json(route, owner);
    if (path === "/api/v1/evidence-graphs" && url.searchParams.get("limit") === "100") {
      return json(route, [{ graph: { graph_id: "owned-graph", revision: 2 }, revision_digest: digest }]);
    }
    if (path === "/api/v1/evidence-graphs/owned-graph") {
      return json(route, { graph: { graph_id: "owned-graph", revision: 2 }, revision_digest: digest });
    }
    if (path === "/api/v1/evidence-graphs/owned-graph/inspection") {
      if (options.stale) return json(route, { detail: "Evidence graph revision changed" }, 409);
      return json(route, projection);
    }
    if (path === "/api/v1/evidence-graphs/owned-graph/comparison") {
      if (options.staleComparison) return json(route, { detail: "Evidence graph revision changed" }, 409);
      return json(route, comparison);
    }
    if (path === "/api/v1/evidence-graphs/owned-graph/comparison/export") {
      return json(route, sharedComparison);
    }
    if (path.startsWith("/api/v1/evidence-graphs/foreign-graph")) {
      return json(route, { detail: "Evidence graph not found" }, 404);
    }
    return json(route, { detail: "Not found" }, 404);
  });
  return writes;
}

test("keyboard reaches bounded relation pages and missing evidence remains explicit", async ({ page }) => {
  const writes = await installOwner(page);
  await page.goto("/maps");
  await expect(page.getByRole("heading", { name: "Evidence map" })).toBeVisible();
  await page.getByRole("button", { name: "owned-graph" }).click();
  await page.getByRole("button", { name: "Inspect current revision" }).click();
  await expect(page.getByRole("button", { name: "relation-01" })).toBeVisible();
  await expect(page.getByRole("button", { name: "relation-30" })).toHaveCount(0);
  await page.getByRole("button", { name: "Next" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "relation-30" })).toBeVisible();
  await page.getByRole("button", { name: "relation-30" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Selected evidence details")).toContainText("recorded non-causal relation");
  await page.getByRole("combobox", { name: "Node status" }).selectOption("missing");
  await expect(page.getByRole("button", { name: "measure-1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "claim-1" })).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(page.url()).not.toContain("owned-graph");
  await expect(page.getByRole("button", { name: /edit|promote|export/i })).toHaveCount(0);
});

test("foreign and stale graph failures never render a projection", async ({ page }) => {
  const writes = await installOwner(page, { stale: true });
  await page.goto("/maps");
  await page.getByRole("textbox", { name: "Graph ID" }).fill("foreign-graph");
  await page.getByRole("button", { name: "Inspect current revision" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Evidence graph not found" })).toBeVisible();
  await expect(page.getByLabel("Evidence relation inspector")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Graph ID" }).fill("owned-graph");
  await page.getByRole("button", { name: "Inspect current revision" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "revision changed" })).toBeVisible();
  await expect(page.getByLabel("Evidence relation inspector")).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("revision diff remains keyboard reachable and downloads only redacted JSON", async ({ page }) => {
  const writes = await installOwner(page);
  await page.goto("/maps");
  await page.getByRole("button", { name: "owned-graph" }).click();
  await page.getByRole("button", { name: "Inspect current revision" }).click();
  await page.getByRole("button", { name: "Compare revisions" }).focus();
  await page.keyboard.press("Enter");
  const section = page.getByLabel("Evidence revision comparison");
  await expect(section).toContainText("private@example.test");
  await expect(section).toContainText("Study inference: unavailable");
  await expect(section).toContainText("Changed relations (1)");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download redacted JSON diff" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("evidence-comparison-r1-r2.json");
  const content = readFileSync(await download.path(), "utf8");
  expect(JSON.parse(content).objects[0].handle).toBe("object-001");
  expect(content).not.toContain("private@example.test");
  expect(content).not.toContain("subject_ref");
  expect(writes).toEqual([]);
});

test("stale comparison never renders a diff or download", async ({ page }) => {
  await installOwner(page, { staleComparison: true });
  await page.goto("/maps");
  await page.getByRole("button", { name: "owned-graph" }).click();
  await page.getByRole("button", { name: "Inspect current revision" }).click();
  await page.getByRole("button", { name: "Compare revisions" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "revision changed" })).toBeVisible();
  await expect(page.getByLabel("Evidence revision comparison")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download redacted JSON diff" })).toHaveCount(0);
});
