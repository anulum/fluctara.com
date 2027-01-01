// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2027 Miroslav Šotek. All rights reserved.
// © Code 2020–2027 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real exported browser finding lifecycle and owner boundaries
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import type { Export } from "../../src/lib/evidence-findings/contracts";
import { LANGUAGE_KEY } from "../../src/lib/i18n";
import { SESSION_EPOCH_KEY } from "../../src/lib/session-transition";

interface FixtureAccount { token: string; csrf: string; user: { id: string } }
function accounts(): FixtureAccount[] { return JSON.parse(readFileSync("output/playwright/evidence-findings-real-state.json", "utf8")) as FixtureAccount[]; }
async function select(context: BrowserContext, index: number | null) {
  await context.clearCookies();
  if (index === null) return;
  const session = accounts()[index];
  await context.addCookies([
    { name: "fl_access", value: session.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" },
    { name: "fl_csrf", value: session.csrf, domain: "127.0.0.1", path: "/", httpOnly: false, sameSite: "Lax" },
  ]);
}
async function begin(page: Page, id: string) {
  await page.getByRole("button", { name: "New finding", exact: true }).click();
  const editor = page.getByRole("region", { name: "New finding" });
  await expect(editor.getByRole("button", { name: "Save finding", exact: true })).toBeEnabled();
  const source = editor.getByRole("combobox", { name: "Owned source graph", exact: true });
  const graph = await source.locator("option").nth(1).getAttribute("value");
  expect(graph).toBeTruthy();
  await source.selectOption(graph!);
  await editor.getByRole("combobox", { name: "Source object", exact: true }).selectOption("adverse_event-1");
  await editor.getByLabel("Finding ID (optional)", { exact: true }).fill(id);
  await editor.getByLabel("Structured reason", { exact: true }).fill("synthetic_browser_observation");
  return editor;
}
test.beforeEach(async ({ context }) => {
  await context.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await select(context, 0);
});

test("keyboard discovery, complete fields, correction, history, server receipt and actual JSON download", async ({ page }) => {
  const id = "finding.browser." + randomUUID();
  const observed = new Set<string>();
  page.on("request", (request) => { const url = new URL(request.url()); if (url.pathname.startsWith("/api/v1/evidence-findings")) observed.add(request.method() + " " + url.pathname); });
  await page.goto("/discover");
  const destination = page.locator('main a[href="/evidence/findings"]').first();
  await destination.focus(); await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/evidence\/findings$/);
  await expect(page.getByRole("heading", { name: "Evidence findings", exact: true })).toBeVisible();
  const editor = await begin(page, id);
  await editor.getByLabel("Finding ID (optional)", { exact: true }).fill("finding.invalid/path");
  await editor.getByRole("button", { name: "Save finding", exact: true }).click();
  expect(await editor.getByLabel("Finding ID (optional)", { exact: true }).evaluate((element: HTMLInputElement) => element.checkValidity())).toBe(false);
  expect(observed.has("POST /api/v1/evidence-findings")).toBe(false);
  await editor.getByLabel("Finding ID (optional)", { exact: true }).fill(id);
  await editor.getByRole("combobox", { name: "Observation basis", exact: true }).selectOption("prespecified_analysis");
  await editor.getByRole("combobox", { name: "Review priority", exact: true }).selectOption("review");
  await editor.getByLabel("Unit (optional)", { exact: true }).fill("declared_unit");
  await editor.getByLabel("Expected category (optional)", { exact: true }).fill("declared_expected");
  await editor.getByLabel("Observed category (optional)", { exact: true }).fill("declared_observed");
  await editor.getByRole("combobox", { name: "Completeness", exact: true }).selectOption("partial");
  await editor.getByRole("combobox", { name: "Adherence", exact: true }).selectOption("partial");
  await editor.getByLabel("Affects a prespecified endpoint", { exact: true }).check();
  await editor.getByText("Additional declared links (optional)", { exact: true }).click();
  for (const label of ["Programme", "Protocol", "Qualification", "Setup", "Delivery receipt", "Outcome registry", "Claim"]) {
    await editor.getByLabel(label + " · Object ID", { exact: true }).fill("declared." + label.replaceAll(" ", "_"));
    await editor.getByLabel(label + " · Version", { exact: true }).fill("v1");
  }
  await editor.getByRole("button", { name: "Save finding", exact: true }).click();
  const current = page.getByRole("region", { name: "Current finding", exact: true });
  await expect(current.getByRole("article", { name: id + " · Revision 1", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reload findings", exact: true }).click();
  await page.getByRole("button", { name: "Open finding " + id, exact: true }).click();
  await expect(current.getByRole("article", { name: id + " · Revision 1", exact: true })).toBeVisible();
  await current.getByRole("button", { name: "Correct this finding", exact: true }).click();
  const correction = page.getByRole("region", { name: "Correct this finding", exact: true });
  await correction.getByLabel("Structured reason", { exact: true }).fill("explicit_browser_correction");
  await correction.getByLabel("Correction reason", { exact: true }).fill("source_review");
  await correction.getByRole("button", { name: "Save correction", exact: true }).click();
  await expect(current.getByRole("article", { name: id + " · Revision 2", exact: true })).toBeVisible();
  await current.getByRole("button", { name: "Read complete history", exact: true }).click();
  await expect(current.getByRole("article", { name: id + " · Revision 1", exact: true })).toBeVisible();
  await current.getByRole("button", { name: "Check server integrity", exact: true }).click();
  await expect(current.getByText(/Server verified revisions: 2/)).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await current.getByRole("button", { name: "Download full JSON history", exact: true }).click();
  const download = await downloadPromise, path = await download.path();
  expect(path).toBeTruthy();
  const exported = JSON.parse(readFileSync(path!, "utf8")) as Export;
  expect(exported.finding_id).toBe(id); expect(exported.history).toHaveLength(2);
  expect(exported.history[1].claim).toEqual({ object_id: "declared.Claim", version: "v1" });
  expect(exported.history[1].observation).toMatchObject({ expected_category: "declared_expected", adherence: "partial", affects_prespecified_endpoint: true });
  await current.getByRole("button", { name: "Withdraw finding", exact: true }).click();
  await current.getByLabel("Action reason", { exact: true }).fill("explicit_browser_withdrawal");
  await current.getByLabel("I understand that the full earlier history remains", { exact: true }).check();
  await current.getByRole("button", { name: "Confirm action", exact: true }).click();
  await expect(current.getByText("This terminal finding cannot be corrected or changed again.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Read reports", exact: true }).click();
  await expect(page.getByRole("region", { name: "Review proposals and aggregate", exact: true })).toBeVisible();
  expect(observed).toContain("POST /api/v1/evidence-findings");
  expect(observed).toContain("GET /api/v1/evidence-findings");
  expect(observed).toContain("GET /api/v1/evidence-findings/" + id);
  for (const suffix of ["revisions", "withdrawals"]) expect(observed).toContain("POST /api/v1/evidence-findings/" + id + "/" + suffix);
  for (const suffix of ["history", "integrity", "export"]) expect(observed).toContain("GET /api/v1/evidence-findings/" + id + "/" + suffix);
  for (const suffix of ["aggregate", "impact-summary"]) expect(observed).toContain("GET /api/v1/evidence-findings/" + suffix);
});

test("explicit rights tombstone preserves original subject references in the downloaded history", async ({ page }) => {
  const id = "finding.rights-browser." + randomUUID();
  await page.goto("/evidence/findings");
  await expect(page.getByRole("button", { name: "New finding", exact: true })).toBeEnabled();
  const editor = await begin(page, id);
  await editor.getByRole("button", { name: "Save finding", exact: true }).click();
  const current = page.getByRole("region", { name: "Current finding", exact: true });
  await current.getByRole("button", { name: "Pseudonymise current subject", exact: true }).click();
  await expect(current.getByText(/not erasure of earlier subject references/)).toBeVisible();
  await current.getByLabel("Action reason", { exact: true }).fill("explicit_rights_request");
  await current.getByLabel("I understand that the full earlier history remains", { exact: true }).check();
  await current.getByRole("button", { name: "Confirm action", exact: true }).click();
  await expect(current.getByText("This terminal finding cannot be corrected or changed again.", { exact: true })).toBeVisible();
  const received = page.waitForEvent("download");
  await current.getByRole("button", { name: "Download full JSON history", exact: true }).click();
  const download = await received, path = await download.path();
  const exported = JSON.parse(readFileSync(path!, "utf8")) as Export;
  expect(exported.history[1].subject_ref).toBe("subject:" + "0".repeat(32));
  expect(exported.history[0].subject_ref).not.toBe(exported.history[1].subject_ref);
});

test("actual aggregate retains complementary suppression and proposed actions", async ({ page, context }) => {
  await select(context, 2); await page.goto("/evidence/findings");
  await expect(page.getByRole("button", { name: "Read reports", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Read reports", exact: true }).click();
  const reports = page.getByRole("region", { name: "Review proposals and aggregate", exact: true });
  await expect(reports.getByText("Safety review proposed", { exact: true })).toBeVisible();
  await expect(reports.getByText("Total findings: 10 · Distinct pseudonymous subjects: 10", { exact: true })).toBeVisible();
  await expect(reports.getByText("Hidden by the privacy threshold", { exact: true })).toHaveCount(5);
  await page.getByLabel("Claim filter (optional)", { exact: true }).fill("absent");
  await page.getByRole("button", { name: "Read reports", exact: true }).click();
  await expect(reports.getByText("No review actions proposed.", { exact: true })).toBeVisible();
});

test("actual empty and anonymous owners never display another account's findings", async ({ page, context }) => {
  await select(context, 1); await page.goto("/evidence/findings");
  await expect(page.getByText("No findings match these filters.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "New finding", exact: true }).click();
  await expect(page.getByText(/A finding needs an existing owned evidence graph/)).toBeVisible();
  expect(await page.getByText("finding.alice.0", { exact: true }).count()).toBe(0);
  await select(context, null); await page.reload();
  await expect(page.getByRole("link", { name: "Sign in to view your findings", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "New finding", exact: true })).toHaveCount(0);
});

test("Slovak rendering and a live cookie-account switch discard the previous workspace", async ({ page, context }) => {
  await page.goto("/evidence/findings");
  await expect(page.getByRole("button", { name: "Open finding finding.alice.0", exact: true })).toBeVisible();
  await select(context, 1);
  await page.evaluate(([language, epoch]) => {
    localStorage.setItem(language, "sk");
    window.dispatchEvent(new StorageEvent("storage", { key: language, newValue: "sk" }));
    const value = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" });
    localStorage.setItem(epoch, value);
    window.dispatchEvent(new StorageEvent("storage", { key: epoch, newValue: value }));
  }, [LANGUAGE_KEY, SESSION_EPOCH_KEY]);
  await expect(page.getByRole("heading", { name: "Evidencia nálezov", exact: true })).toBeVisible();
  await expect(page.getByText("Týmto filtrom nezodpovedá žiadny nález.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open finding finding.alice.0", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Nový nález", exact: true }).click();
  await expect(page.getByText(/Nález potrebuje existujúci vlastnený graf evidencie/)).toBeVisible();
});

test("a lost real create acknowledgement is replayed once with the same explicit key", async ({ page }) => {
  const id = "finding.browser-replay." + randomUUID(), keys: string[] = [];
  let lost = false;
  await page.route("**/api/v1/evidence-findings", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    keys.push(route.request().postDataJSON().idempotency_key);
    const actual = await route.fetch();
    expect(actual.status()).toBe(201);
    if (!lost) { lost = true; await route.abort("failed"); }
    else await route.fulfill({ response: actual });
  });
  await page.goto("/evidence/findings");
  await expect(page.getByRole("button", { name: "New finding", exact: true })).toBeEnabled();
  const editor = await begin(page, id);
  const graph = await editor.getByRole("combobox", { name: "Owned source graph", exact: true }).inputValue();
  await editor.getByRole("button", { name: "Save finding", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await editor.getByLabel("Graph ID", { exact: true }).fill(graph);
  await editor.getByRole("button", { name: "Read exact graph ID", exact: true }).click();
  await expect(editor.getByRole("button", { name: "Save finding", exact: true })).toBeEnabled();
  await editor.getByRole("button", { name: "Save finding", exact: true }).click();
  await expect(page.getByRole("article", { name: id + " · Revision 1", exact: true })).toBeVisible();
  expect(keys).toHaveLength(2); expect(keys[1]).toBe(keys[0]);
  const actual = await page.request.get("/api/v1/evidence-findings?limit=200");
  expect((await actual.json() as { finding_id: string }[]).filter((row) => row.finding_id === id)).toHaveLength(1);
});

test("a second actual writer wins CAS and the stale browser correction is refused", async ({ page }) => {
  const id = "finding.browser-cas." + randomUUID();
  await page.goto("/evidence/findings");
  await expect(page.getByRole("button", { name: "New finding", exact: true })).toBeEnabled();
  const editor = await begin(page, id);
  await editor.getByRole("button", { name: "Save finding", exact: true }).click();
  const current = page.getByRole("region", { name: "Current finding", exact: true });
  await current.getByRole("button", { name: "Correct this finding", exact: true }).click();
  const response = await page.request.get("/api/v1/evidence-findings/" + id);
  const first = await response.json();
  const request = Object.fromEntries(["subject_ref", "kind", "basis", "concern_level", "occurred_at", "source", "evidence_graph", "observation", "programme", "protocol", "qualification", "setup", "delivery_receipt", "outcome_registry", "claim", "contradicts_finding_id"].map((key) => [key, first[key]]));
  const winner = await page.request.post("/api/v1/evidence-findings/" + id + "/revisions", {
    headers: { "X-CSRF-Token": accounts()[0].csrf },
    data: { ...request, observation: { ...first.observation, reason_code: "real_other_writer" }, expected_revision: 1, expected_sha256: first.finding_sha256, correction_reason: "second_writer" },
  });
  expect(winner.status()).toBe(201);
  const correction = page.getByRole("region", { name: "Correct this finding", exact: true });
  await correction.getByLabel("Structured reason", { exact: true }).fill("stale_browser_writer");
  await correction.getByLabel("Correction reason", { exact: true }).fill("stale_review");
  await correction.getByRole("button", { name: "Save correction", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  const actual = await page.request.get("/api/v1/evidence-findings/" + id);
  expect(await actual.json()).toEqual(await winner.json());
  await expect(page.getByRole("article", { name: id + " · Revision 2", exact: true })).toHaveCount(0);
});

test("actual corrupted list data is refused and an explicit fresh read recovers", async ({ page }) => {
  // The fault is switched off instead of unrouted: unrouting a page route while one of its
  // requests is in flight let Playwright hand that request on to the context route above,
  // whose continue() then failed with "Route is already handled". With fallback() every
  // request is decided by exactly one handler.
  let corrupt = true, inFlight = 0;
  await page.route("**/api/v1/evidence-findings?*", async (route) => {
    if (!corrupt) return route.fallback();
    inFlight += 1;
    try {
      const actual = await route.fetch(), body = await actual.json();
      body[0].finding_id = "";
      await route.fulfill({ response: actual, json: body });
    } finally {
      inFlight -= 1;
    }
  });
  await page.goto("/evidence/findings");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open finding finding.alice.0", exact: true })).toHaveCount(0);
  // Remove the fault, then let every intercepted real response finish before the fresh read.
  corrupt = false;
  await expect.poll(() => inFlight).toBe(0);
  await page.getByRole("button", { name: "Reload findings", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open finding finding.alice.0", exact: true })).toBeVisible();
});

/** Publish the new cookie generation from another same-origin tab. */
async function changeClaimOwner(page: Page) {
  const context = page.context();
  const peer = await context.newPage();
  try {
    await peer.goto("/login");
    await select(context, 1);
    await peer.evaluate((key) => {
      localStorage.setItem(key, JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" }));
    }, SESSION_EPOCH_KEY);
  } finally {
    await peer.close();
  }
  await expect(page.getByText("Findings bob", { exact: true })).toBeAttached();
}

test("claim submission drafts are private across account changes", async ({ page }) => {
  await page.goto("/evidence/claims");
  const statement = page.getByRole("textbox", { name: "Statement", exact: true });
  await statement.fill("Private draft for the first account");
  await page.getByLabel("Source ID", { exact: true }).fill("private.source");
  const loaded = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/v1/claims" && response.status() === 200,
  );
  await changeClaimOwner(page);
  await loaded;
  await expect(statement).toHaveValue("");
  await expect(page.getByLabel("Source ID", { exact: true })).toHaveValue("");
  await statement.fill("New owner draft");
  await expect(statement).toHaveValue("New owner draft");
});

test("claim history and corrections disappear even if the next owner's list fails", async ({ page }) => {
  await select(page.context(), 2);
  const id = randomUUID();
  const digest = `sha256:${createHash("sha256").update(id).digest("hex")}`;
  const created = await page.request.post("/api/v1/evidence-graphs", {
    headers: { "X-CSRF-Token": accounts()[2].csrf },
    data: {
      subject_id: id, idempotency_key: id, purpose_id: "synthetic_browser_qualification",
      objects: [{ object_id: "adverse_event-1", kind: "adverse_event", version: "v1", state: "present",
        digest, recorded_at: new Date().toISOString(), metadata: {} }],
    },
  });
  expect(created.ok()).toBe(true);
  const { graph, revision_digest } = await created.json();
  await page.goto("/evidence/claims");
  const statement = "Synthetic observation " + id;
  await page.getByLabel("Statement", { exact: true }).fill(statement);
  await page.getByLabel("Source ID", { exact: true }).fill("source.browser");
  await page.getByLabel("Source version", { exact: true }).fill("1");
  await page.getByLabel("Source SHA-256", { exact: true }).fill(digest);
  await page.getByLabel("Initial Evidence Graph ID", { exact: true }).fill(graph.graph_id);
  await page.getByLabel("Initial Evidence Graph SHA-256", { exact: true }).fill(revision_digest);
  await page.getByLabel("Expiry", { exact: true }).fill(new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  await page.getByRole("button", { name: "Submit claim", exact: true }).click();
  const claim = page.getByRole("article").filter({ hasText: statement });
  await claim.getByRole("button", { name: "History" }).click();
  const history = page.getByRole("heading", { name: /Immutable history for/ });
  await expect(history).toBeVisible();
  await claim.getByRole("button", { name: "Correct" }).click();
  const dialog = page.getByRole("dialog", { name: "Append a correction" });
  await dialog.getByLabel("Correction reason").fill("Private correction");
  await page.route("**/api/v1/claims?limit=*", (route) => route.abort());
  await changeClaimOwner(page);
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(history).toHaveCount(0);
  await expect(claim).toHaveCount(0);
  await expect(page.getByText("Claim submitted with exact evidence custody")).toHaveCount(0);
});
