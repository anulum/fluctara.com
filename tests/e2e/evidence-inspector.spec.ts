// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-browser read-only evidence inspector regression

import { expect, test, type Page, type Route } from "@playwright/test";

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

async function json(route: Route, value: unknown, status = 200): Promise<void> {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
}

async function installOwner(page: Page, options: { stale?: boolean } = {}): Promise<string[]> {
  const writes: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem("fluctara_user", JSON.stringify({
      id: "map01-e2e", email: "map01@example.test", display_name: "MAP01",
    }));
  });
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (route.request().method() !== "GET") writes.push(`${route.request().method()} ${path}`);
    if (path === "/api/v1/auth/me") return json(route, { id: "map01-e2e", email: "map01@example.test", display_name: "MAP01" });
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
