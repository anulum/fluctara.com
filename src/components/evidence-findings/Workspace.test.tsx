// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual HTTP structured finding workspace flows
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
import { FindingsClient, findingSessionGeneration } from "@/lib/evidence-findings/client";
import { parseContent } from "@/lib/evidence-findings/parse";
import { referenceKeys } from "@/lib/evidence-findings/contracts";
import { findingMessages } from "@/lib/evidence-findings/messages";
import { Workspace } from "./Workspace";

let account = "";
beforeAll(async () => {
  await startRuntime("tests/e2e/serve_evidence_findings_runtime.py");
  account = (await actualJson("/api/v1/auth/me") as { id: string }).id;
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(() => { cleanup(); vi.restoreAllMocks(); globalThis.fetch = runtimeFetch; selectAccount(0); localStorage.removeItem(SESSION_EPOCH_KEY); });
const mount = (owner = account, language = "en") => render(<Workspace account={owner} generation={findingSessionGeneration()} messages={findingMessages(language)} language={language} />);
const value = (element: HTMLElement, text: string) => fireEvent.change(element, { target: { value: text } });

it("creates, corrects, reads history and integrity, then confirms an actual terminal revision", async () => {
  let loaded!: () => void;
  const initialRead = new Promise<void>(resolve => { loaded = resolve; });
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (String(input).includes("/evidence-findings?")) { await response.clone().arrayBuffer(); loaded(); }
    return response;
  };
  mount();
  await act(async () => { await initialRead; });
  globalThis.fetch = runtimeFetch;
  fireEvent.click(await screen.findByRole("button", { name: "Open finding finding.alice.0" }));
  expect(await screen.findByRole("region", { name: "Current finding" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Read complete history" }));
  await screen.findByText("Operation completed.");
  fireEvent.click(screen.getByRole("button", { name: "Check server integrity" }));
  await screen.findByText(/Server verified revisions: 1/);
  fireEvent.click(screen.getByRole("button", { name: "New finding" }));
  const editor = await screen.findByRole("region", { name: "New finding" });
  await screen.findByText("Operation completed.");
  const graph = await actualJson("/api/v1/evidence-graphs") as { graph: { graph_id: string } }[];
  value(within(editor).getByLabelText("Owned source graph"), graph[0].graph.graph_id);
  value(within(editor).getByLabelText("Source object"), "adverse_event-1");
  value(within(editor).getByLabelText("Finding ID (optional)"), "finding.workspace");
  value(within(editor).getByLabelText("Structured reason"), "caller_observation");
  fireEvent.click(within(editor).getByRole("button", { name: "Save finding" }));
  await screen.findByRole("article", { name: "finding.workspace · Revision 1" });
  fireEvent.click(screen.getByRole("button", { name: "Correct this finding" }));
  const correction = screen.getByRole("region", { name: "Correct this finding" });
  value(within(correction).getByLabelText("Structured reason"), "caller_correction");
  value(within(correction).getByLabelText("Correction reason"), "explicit_review");
  fireEvent.click(within(correction).getByRole("button", { name: "Save correction" }));
  await screen.findByRole("article", { name: "finding.workspace · Revision 2" });
  fireEvent.click(screen.getByRole("button", { name: "Withdraw finding" }));
  expect(screen.getByText(/Earlier records remain in history and exports/)).toBeInTheDocument();
  value(screen.getByLabelText("Action reason"), "explicit_withdrawal");
  fireEvent.click(screen.getByLabelText("I understand that the full earlier history remains"));
  fireEvent.click(screen.getByRole("button", { name: "Confirm action" }));
  await screen.findByRole("article", { name: "finding.workspace · Revision 3" });
  expect(screen.getByText("This terminal finding cannot be corrected or changed again.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Correct this finding" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Read reports" }));
  expect(await screen.findByText("Hidden by the privacy threshold")).toBeInTheDocument();
}, 30_000);

it("shows actual empty Slovak data and unavailable source choices", async () => {
  selectAccount(1); const bob = (await actualJson("/api/v1/auth/me") as { id: string }).id;
  mount(bob, "sk");
  await screen.findByText("Týmto filtrom nezodpovedá žiadny nález.");
  fireEvent.click(screen.getByRole("button", { name: "Nový nález" }));
  await screen.findByText(/Nález potrebuje existujúci vlastnený graf evidencie/);
  fireEvent.click(screen.getByRole("button", { name: "Zavrieť formulár" }));
  expect(screen.queryByRole("region", { name: "Nový nález" })).not.toBeInTheDocument();
});

it("shows real read-only proposal types and preserves suppressed aggregate cells", async () => {
  selectAccount(2); const cara = (await actualJson("/api/v1/auth/me") as { id: string }).id;
  mount(cara);
  await screen.findByRole("button", { name: "Open finding finding.cara.0" });
  fireEvent.click(screen.getByRole("button", { name: "Read reports" }));
  await screen.findByText("Safety review proposed");
  expect(screen.getByText("Total findings: 10 · Distinct pseudonymous subjects: 10")).toBeInTheDocument();
  expect(screen.getAllByText("Hidden by the privacy threshold")).toHaveLength(5);
  value(screen.getByLabelText("Claim filter (optional)"), "absent");
  fireEvent.click(screen.getByRole("button", { name: "Read reports" }));
  await screen.findByText("No review actions proposed.");
});

async function newEditor(id: string) {
  fireEvent.click(screen.getByRole("button", { name: "New finding" }));
  const editor = await screen.findByRole("region", { name: "New finding" });
  await waitFor(() => expect(within(editor).getByRole("button", { name: "Save finding" })).toBeEnabled());
  const graphs = await actualJson("/api/v1/evidence-graphs") as { graph: { graph_id: string } }[];
  value(within(editor).getByLabelText("Owned source graph"), graphs[0].graph.graph_id);
  value(within(editor).getByLabelText("Source object"), "adverse_event-1");
  value(within(editor).getByLabelText("Finding ID (optional)"), id);
  value(within(editor).getByLabelText("Structured reason"), "caller_observation");
  return editor;
}

it("submits complete declared references and a contradiction, corrects its time and confirms rights handling", async () => {
  mount(); await screen.findByRole("button", { name: "Open finding finding.alice.0" });
  const editor = await newEditor("finding.complete-form");
  value(within(editor).getByLabelText("Finding kind"), "contradictory_replication");
  value(within(editor).getByLabelText("Contradicted finding ID"), "finding.alice.0");
  for (const key of referenceKeys) {
    const id = editor.querySelector<HTMLInputElement>(`[name="${key}.object_id"]`)!;
    const version = editor.querySelector<HTMLInputElement>(`[name="${key}.version"]`)!;
    value(id, "declared." + key); value(version, "v2");
  }
  value(within(editor).getByLabelText("Reported direction"), "not_assessed");
  value(within(editor).getByLabelText("Unit (optional)"), "caller-unit");
  value(within(editor).getByLabelText("Expected category (optional)"), "expected");
  value(within(editor).getByLabelText("Observed category (optional)"), "observed");
  fireEvent.click(within(editor).getByLabelText("Affects a prespecified endpoint"));
  fireEvent.click(within(editor).getByRole("button", { name: "Save finding" }));
  await screen.findByRole("article", { name: "finding.complete-form · Revision 1" });
  fireEvent.click(screen.getByRole("button", { name: "Correct this finding" }));
  const correction = screen.getByRole("region", { name: "Correct this finding" });
  value(within(correction).getByLabelText("Occurrence time (UTC)"), "2026-10-01T12:30:00");
  value(within(correction).getByLabelText("Correction reason"), "explicit_time_correction");
  fireEvent.click(within(correction).getByRole("button", { name: "Save correction" }));
  await screen.findByRole("article", { name: "finding.complete-form · Revision 2" });
  fireEvent.click(screen.getByRole("button", { name: "Pseudonymise current subject" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel action" }));
  expect(screen.queryByLabelText("Action reason")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Pseudonymise current subject" }));
  const terminalForm = screen.getByLabelText("Action reason").closest("form")!;
  fireEvent.submit(terminalForm);
  expect(screen.getByRole("article", { name: "finding.complete-form · Revision 2" })).toBeInTheDocument();
  value(screen.getByLabelText("Action reason"), "owner_rights_request");
  fireEvent.click(screen.getByLabelText("I understand that the full earlier history remains"));
  fireEvent.click(screen.getByRole("button", { name: "Confirm action" }));
  await screen.findByRole("article", { name: "finding.complete-form · Revision 3" });
  expect(screen.getByText("This terminal finding cannot be corrected or changed again.")).toBeVisible();
}, 30_000);

it("filters real owner data, looks up an exact owned source and rejects incomplete form submissions", async () => {
  mount(); await screen.findByRole("button", { name: "Open finding finding.alice.0" });
  value(screen.getByLabelText("Finding kind"), "device_artifact");
  value(screen.getByLabelText("Review priority"), "urgent_review");
  value(screen.getByLabelText("Maximum records (1–200)"), "1");
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await screen.findByText("No findings match these filters.");
  fireEvent.click(screen.getByRole("button", { name: "Reload findings" }));
  await screen.findByText("Operation completed.");
  fireEvent.click(screen.getByRole("button", { name: "New finding" }));
  const editor = await screen.findByRole("region", { name: "New finding" });
  await waitFor(() => expect(within(editor).getByRole("button", { name: "Save finding" })).toBeEnabled());
  fireEvent.submit(editor.querySelector("form")!);
  await within(editor).findByRole("alert");
  const graph = (await actualJson("/api/v1/evidence-graphs") as { graph: { graph_id: string } }[])[0].graph.graph_id;
  value(within(editor).getByLabelText("Graph ID"), graph);
  fireEvent.click(within(editor).getByRole("button", { name: "Read exact graph ID" }));
  await waitFor(() => expect(within(editor).getByRole("button", { name: "Save finding" })).toBeEnabled());
  value(within(editor).getByLabelText("Owned source graph"), graph);
  value(within(editor).getByLabelText("Source object"), "adverse_event-1");
  value(within(editor).getByLabelText("Structured reason"), "caller_observation");
  value(within(editor).getByLabelText("Finding ID (optional)"), "finding.invalid/path");
  fireEvent.submit(editor.querySelector("form")!);
  expect(within(editor).getByRole("alert")).toHaveTextContent("Custom IDs cannot contain /");
  value(within(editor).getByLabelText("Finding ID (optional)"), "finding.valid-form");
  value(editor.querySelector<HTMLInputElement>('[name="programme.object_id"]')!, "partial-link");
  fireEvent.submit(editor.querySelector("form")!);
  expect(within(editor).getByRole("alert")).toBeVisible();
  fireEvent.click(within(editor).getByRole("button", { name: "Close editor" }));
  expect(screen.queryByRole("region", { name: "New finding" })).toBeNull();
});

it("keeps one idempotency key after an actual create commits but its acknowledgement is lost", async () => {
  mount(); await screen.findByRole("button", { name: "Open finding finding.alice.0" });
  const editor = await newEditor("finding.lost-ack");
  const keys: string[] = []; let lose = true;
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (String(input) === "/api/v1/evidence-findings" && init?.method === "POST") {
      keys.push(JSON.parse(String(init.body)).idempotency_key);
      if (lose) { lose = false; await response.arrayBuffer(); throw new TypeError("Interrupted acknowledgement"); }
    }
    return response;
  };
  fireEvent.click(within(editor).getByRole("button", { name: "Save finding" }));
  await screen.findByRole("alert");
  expect(screen.queryByRole("article", { name: "finding.lost-ack · Revision 1" })).toBeNull();
  const graph = (await actualJson("/api/v1/evidence-graphs") as { graph: { graph_id: string } }[])[0].graph.graph_id;
  value(within(editor).getByLabelText("Graph ID"), graph);
  fireEvent.click(within(editor).getByRole("button", { name: "Read exact graph ID" }));
  await waitFor(() => expect(within(editor).getByRole("button", { name: "Save finding" })).toBeEnabled());
  fireEvent.click(within(editor).getByRole("button", { name: "Save finding" }));
  await screen.findByRole("article", { name: "finding.lost-ack · Revision 1" });
  expect(keys).toHaveLength(2); expect(keys[1]).toBe(keys[0]);
  expect((await actualJson("/api/v1/evidence-findings?limit=200") as { finding_id: string }[]).filter((row) => row.finding_id === "finding.lost-ack")).toHaveLength(1);
});

it("refuses a stale correction after a second real writer wins, without overwriting it", async () => {
  mount(); fireEvent.click(await screen.findByRole("button", { name: "Open finding finding.alice.0" }));
  await screen.findByRole("article", { name: "finding.alice.0 · Revision 1" });
  fireEvent.click(screen.getByRole("button", { name: "Correct this finding" }));
  const editor = screen.getByRole("region", { name: "Correct this finding" });
  fireEvent.submit(editor.querySelector("form")!);
  await within(editor).findByRole("alert");
  const c = new FindingsClient(account, findingSessionGeneration(), new AbortController().signal);
  const original = await c.get("finding.alice.0");
  const winner = await c.revise(original.finding_id, { ...parseContent(original), observation: { ...original.observation, reason_code: "actual_second_writer" }, expected_revision: original.revision, expected_sha256: original.finding_sha256, correction_reason: "second_writer" });
  value(within(editor).getByLabelText("Structured reason"), "stale_writer");
  value(within(editor).getByLabelText("Correction reason"), "stale_review");
  fireEvent.click(within(editor).getByRole("button", { name: "Save correction" }));
  await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThan(0));
  expect(await c.get(original.finding_id)).toEqual(winner);
  expect(screen.queryByRole("article", { name: "finding.alice.0 · Revision 2" })).toBeNull();
});

it("does not show a false empty state after a real bootstrap network interruption", async () => {
  globalThis.fetch = async (input, init) => { const response = await runtimeFetch(input, init); if (String(input).includes("evidence-findings?")) { await response.arrayBuffer(); throw new TypeError("Interrupted response"); } return response; };
  mount(); await screen.findByRole("alert");
  expect(screen.queryByText("No findings match these filters.")).toBeNull();
  globalThis.fetch = runtimeFetch;
  fireEvent.click(screen.getByRole("button", { name: "Reload findings" }));
  await screen.findByRole("button", { name: "Open finding finding.alice.0" });
});

it("cancels actual bootstrap and explicit reads and refuses publication after unmount", async () => {
  let received!: () => void; let release!: () => void;
  let arrived = new Promise<void>((resolve) => { received = resolve; });
  let gate = new Promise<void>((resolve) => { release = resolve; });
  globalThis.fetch = async (input, init) => { const response = await runtimeFetch(input, init); if (String(input).includes("evidence-findings?")) { received(); await gate; } return response; };
  const view = mount(); await arrived;
  expect(screen.getByLabelText("Finding kind")).toBeDisabled();
  expect(screen.getByLabelText("Review priority")).toBeDisabled();
  expect(screen.getByLabelText("Maximum records (1–200)")).toBeDisabled();
  expect(screen.getByLabelText("Claim filter (optional)")).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Cancel operation" }));
  await act(async () => { release(); });
  expect(screen.queryByRole("button", { name: "Open finding finding.alice.0" })).toBeNull();
  globalThis.fetch = runtimeFetch;
  fireEvent.click(screen.getByRole("button", { name: "Reload findings" }));
  await screen.findByRole("button", { name: "Open finding finding.alice.0" });
  arrived = new Promise<void>((resolve) => { received = resolve; });
  gate = new Promise<void>((resolve) => { release = resolve; });
  globalThis.fetch = async (input, init) => { const response = await runtimeFetch(input, init); if (String(input).includes("evidence-findings?")) { received(); await gate; } return response; };
  fireEvent.click(screen.getByRole("button", { name: "Reload findings" }));
  await arrived; view.unmount(); await act(async () => { release(); });
  expect(screen.queryByRole("button", { name: "Open finding finding.alice.0" })).toBeNull();
});

it("downloads the actual full history and releases the browser URL after success or a click failure", async () => {
  const blobs: Blob[] = [], names: string[] = [];
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn((blob: Blob) => { blobs.push(blob); return "blob:actual-history"; }) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  let fail = false;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); if (fail) throw new Error("Browser click failed"); });
  mount(); fireEvent.click(await screen.findByRole("button", { name: "Open finding finding.alice.0" }));
  await screen.findByRole("article", { name: "finding.alice.0 · Revision 2" });
  fireEvent.click(screen.getByRole("button", { name: "Download full JSON history" }));
  await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1));
  const contents = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsText(blobs[0]); });
  expect(JSON.parse(contents)).toMatchObject({ finding_id: "finding.alice.0", history: [{ revision: 1 }, { revision: 2 }] });
  expect(names).toEqual(["finding.alice.0.json"]); expect(document.querySelector("a[download]")).toBeNull();
  fail = true; fireEvent.click(screen.getByRole("button", { name: "Download full JSON history" }));
  await screen.findByRole("alert");
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2); expect(document.querySelector("a[download]")).toBeNull();
});

it("does not admit actual records when the account lineage changes during final stream cleanup", async () => {
  const advanceOnFinding = () => {
    globalThis.fetch = async (input, init) => {
      const response = await runtimeFetch(input, init);
      if (String(input).includes("evidence-findings?")) {
        const body = response.body!, getReader = body.getReader.bind(body);
        body.getReader = (() => { const actual = getReader(), cancel = actual.cancel.bind(actual); actual.cancel = async () => { await cancel(); localStorage.setItem(SESSION_EPOCH_KEY, "next-account"); }; return actual; }) as typeof body.getReader;
      }
      return response;
    };
  };
  advanceOnFinding(); mount();
  await waitFor(() => expect(screen.queryByText("Working…")).toBeNull());
  expect(screen.queryByRole("button", { name: "Open finding finding.alice.0" })).toBeNull();
  cleanup(); globalThis.fetch = runtimeFetch; localStorage.removeItem(SESSION_EPOCH_KEY);
  mount(); await screen.findByRole("button", { name: "Open finding finding.alice.0" });
  advanceOnFinding(); fireEvent.click(screen.getByRole("button", { name: "Reload findings" }));
  await waitFor(() => expect(screen.queryByText("Working…")).toBeNull());
  expect(screen.queryByRole("button", { name: "Open finding finding.alice.0" })).toBeNull();
});

it("shows absent protocol and setup labels in a real visible aggregate cell", async () => {
  selectAccount(2); const owner = (await actualJson("/api/v1/auth/me") as { id: string }).id;
  const c = new FindingsClient(owner, findingSessionGeneration(), new AbortController().signal);
  for (let index = 0; index < 5; index += 1) {
    const original = await c.get("finding.cara." + index);
    await c.create({ ...parseContent(original), kind: "worsening_observation", protocol: null, setup: null, finding_id: null, idempotency_key: crypto.randomUUID() });
  }
  mount(owner); await screen.findByRole("button", { name: "Open finding finding.cara.0" });
  fireEvent.click(screen.getByRole("button", { name: "Read reports" }));
  await waitFor(() => expect(screen.getAllByText("Not supplied")).toHaveLength(2));
  const cell = screen.getByRole("heading", { name: "Reported worsening" }).closest("article")!;
  expect(within(cell).getByText("0.3333333333333333")).toBeInTheDocument();
});

it("refuses creation from a source graph that actually advanced after selection", async () => {
  const template = (await actualJson("/api/v1/evidence-graphs") as { graph: { purpose_id: string; objects: unknown[]; relations: unknown[] } }[])[0].graph;
  const graph = await actualJson("/api/v1/evidence-graphs", JSON.stringify({ subject_id: "synthetic-advanced-source", idempotency_key: crypto.randomUUID(), purpose_id: template.purpose_id, objects: template.objects, relations: template.relations })) as { graph: { graph_id: string; objects: { metadata: Record<string, string> }[]; relations: unknown[] } };
  mount(); await screen.findByRole("button", { name: "Open finding finding.alice.0" });
  const editor = await newEditor("finding.advanced-source");
  value(within(editor).getByLabelText("Owned source graph"), graph.graph.graph_id);
  value(within(editor).getByLabelText("Source object"), "adverse_event-1");
  graph.graph.objects[0].metadata = { ...graph.graph.objects[0].metadata, synthetic_correction: "actual_public_graph_revision" };
  await actualJson(`/api/v1/evidence-graphs/${graph.graph.graph_id}/revisions`, JSON.stringify({ expected_revision: 1, correction_reason: "actual_source_advance", objects: graph.graph.objects, relations: graph.graph.relations }));
  fireEvent.click(within(editor).getByRole("button", { name: "Save finding" }));
  await screen.findByRole("alert");
  expect((await actualJson("/api/v1/evidence-findings?limit=200") as { finding_id: string }[]).some((row) => row.finding_id === "finding.advanced-source")).toBe(false);
  expect(screen.queryByRole("article", { name: "finding.advanced-source · Revision 1" })).toBeNull();
});

it("refuses a terminal form whose required reason field disappeared without appending a revision", async () => {
  const c = new FindingsClient(account, findingSessionGeneration(), new AbortController().signal);
  const original = await c.get("finding.alice.0");
  const created = await c.create({ ...parseContent(original), finding_id: "finding.missing-reason", idempotency_key: crypto.randomUUID() });
  mount(); fireEvent.click(await screen.findByRole("button", { name: "Open finding finding.missing-reason" }));
  await screen.findByRole("article", { name: "finding.missing-reason · Revision 1" });
  fireEvent.click(screen.getByRole("button", { name: "Withdraw finding" }));
  const reason = screen.getByLabelText("Action reason"), form = reason.closest("form")!;
  reason.remove(); fireEvent.click(screen.getByLabelText("I understand that the full earlier history remains"));
  fireEvent.submit(form); await screen.findByRole("alert");
  expect(await c.get(created.finding_id)).toEqual(created);
  expect(await c.history(created.finding_id)).toHaveLength(1);
});
