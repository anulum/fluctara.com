// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual source, owner, lifecycle and response-admission qualification
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { actualJson, runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { refusalText } from "../failure-text";
import { SESSION_EPOCH_KEY } from "../session-transition";
import { FindingsClient, findingSessionGeneration } from "./client";
import { findingLabel, findingMessages } from "./messages";
import { parseContent } from "./parse";
import type { Finding, LifecycleChange } from "./contracts";

let account = "";
beforeAll(async () => {
  await startRuntime("tests/e2e/serve_evidence_findings_runtime.py");
  account = (await actualJson("/api/v1/auth/me") as { id: string }).id;
});
afterAll(stopRuntime);
afterEach(() => { globalThis.fetch = runtimeFetch; selectAccount(0); localStorage.removeItem(SESSION_EPOCH_KEY); });
const client = (owner = account, signal = new AbortController().signal) => new FindingsClient(owner, findingSessionGeneration(), signal);
const change = (row: Finding): LifecycleChange => ({ expected_revision: row.revision, expected_sha256: row.finding_sha256, reason_code: "explicit_operator_review" });

it("crosses all eleven actual finding routes and both owned source reads", async () => {
  const c = client(), rows = await c.list("", "", 100);
  expect(rows).toHaveLength(1);
  expect(await c.list("device_artifact", "urgent_review", 1)).toEqual([]);
  const graphs = await c.graphs();
  expect(graphs).toHaveLength(1);
  expect(await c.graph(graphs[0].graph_id)).toEqual(graphs[0]);
  const original = await c.get(rows[0].finding_id), content = parseContent(original);
  const request = { ...content, finding_id: "finding.explicit-lifecycle", idempotency_key: crypto.randomUUID() };
  const first = await c.create(request);
  expect(await c.create(request)).toEqual(first);
  const second = await c.revise(first.finding_id, { ...content, observation: { ...content.observation, reason_code: "explicit_corrected_observation" }, expected_revision: 1, expected_sha256: first.finding_sha256, correction_reason: "source_review" });
  expect(second.lifecycle).toBe("corrected");
  expect(await c.history(first.finding_id)).toEqual([first, second]);
  expect(await c.integrity(first.finding_id)).toMatchObject({ valid: true, verified_revisions: 2, head_sha256: second.finding_sha256 });
  expect(await c.export(first.finding_id)).toEqual({ finding_id: first.finding_id, history: [first, second] });
  expect((await c.impact("claim.1")).actions).toContain("no_positive_evidence");
  expect((await c.aggregate()).suppressed).toBe(true);
  const withdrawn = await c.withdraw(first.finding_id, change(second));
  expect(withdrawn.lifecycle).toBe("withdrawn");
  await expect(c.withdraw(first.finding_id, change(withdrawn))).rejects.toThrow(refusalText(409));
  const rights = await c.create({ ...content, finding_id: null, idempotency_key: crypto.randomUUID() });
  const pseudonymised = await c.pseudonymise(rights.finding_id, change(rights));
  expect(pseudonymised.subject_ref).toBe("subject:" + "0".repeat(32));
  const exported = await c.export(rights.finding_id);
  expect(exported.history[0].subject_ref).toBe(content.subject_ref);
  expect(exported.history[1]).toEqual(pseudonymised);
});

it("admits real thresholded and complementary-suppressed cells and read-only proposals", async () => {
  selectAccount(2);
  const owner = (await actualJson("/api/v1/auth/me") as { id: string }).id, c = client(owner);
  expect(await c.graphs()).toHaveLength(10);
  const report = await c.aggregate();
  expect(report).toMatchObject({ suppressed: false, total_findings: 10, total_distinct_subjects: 10 });
  expect(report.cells.find((cell) => cell.kind === "null_result")).toMatchObject({ suppressed: false, finding_count: 5, distinct_subjects: 5, proportion: 0.5 });
  expect(report.cells.find((cell) => cell.kind === "safety_signal")).toMatchObject({ suppressed: true, protocol_version: null, setup_version: null, finding_count: null, distinct_subjects: null, proportion: null });
  expect((await c.impact("")).actions).toHaveLength(5);
  expect((await c.impact("absent")).finding_ids).toEqual([]);
  expect((await c.impact("")).mutation_authority).toBe("none");
});

it("refuses actual foreign and anonymous sessions without disclosing another owner's record", async () => {
  selectAccount(1);
  await expect(client().get("finding.alice.0")).rejects.toThrow("account could not be verified");
  const bob = (await actualJson("/api/v1/auth/me") as { id: string }).id, c = client(bob);
  expect(await c.list("", "", 200)).toEqual([]);
  expect(await c.graphs()).toEqual([]);
  await expect(c.get("finding.alice.0")).rejects.toThrow(refusalText(404));
  await expect(c.graph("absent")).rejects.toThrow(refusalText(404));
  selectAccount(null); await expect(c.list("", "", 100)).rejects.toThrow(refusalText(401));
});

it("retains one real account lineage across rotation but rejects a different generation", async () => {
  localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ session: "account-lineage", kind: "session", id: "before" }));
  const c = client();
  localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ session: "account-lineage", kind: "refresh", id: "after" }));
  expect((await c.list("", "", 100)).length).toBeGreaterThan(0);
  localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ session: "other-account", kind: "session" }));
  await expect(c.list("", "", 100)).rejects.toThrow("account changed");
});

it("does not send a pre-cancelled operation", async () => {
  const control = new AbortController(); control.abort(); let requests = 0;
  globalThis.fetch = async (input, init) => { requests += 1; return runtimeFetch(input, init); };
  await expect(client(account, control.signal).list("", "", 100)).rejects.toThrow();
  expect(requests).toBe(0);
});

it("provides complete English/Slovak labels without translating source identifiers", () => {
  expect(findingMessages("sk").title).toBe("Evidencia nálezov");
  expect(findingMessages("other").title).toBe("Evidence findings");
  expect(findingLabel("non_adherent", "sk")).toBe("Nedodržané");
  expect(findingLabel("null_result", "en")).toBe("Null result");
  expect(findingLabel("source.custom.v1", "sk")).toBe("source.custom.v1");
});

type Fault = [string, unknown];
const findingFaults: Fault[] = [
  ["", null], ["", []], ["", "bad"], ["schema", "future"], ["finding_id", "foreign"],
  ["revision", 0], ["revision", 1.5], ["revision", 2 ** 31], ["revision", "1"],
  ["operator_id", ""], ["operator_id", "a\nprivate"], ["finding_sha256", "sha256:bad"],
  ["revision_mac", "bad"], ["previous_revision_sha256", "sha256:" + "a".repeat(64)],
  ["correction_reason", "unexpected-genesis"], ["previous_revision_mac", 12],
  ["subject_ref", "subject:bad"], ["recorded_at", "2026-10-02"], ["occurred_at", "2026-02-31T10:00:00Z"],
  ["occurred_at", "2026-99-31T10:00:00Z"], ["source", null], ["evidence_graph", null], ["observation", []],
  ["kind", "diagnosis"], ["kind", "contradictory_replication"], ["kind", "non_adherence"],
  ["observation.direction", "improved"], ["contradicts_finding_id", "other-finding"],
  ["basis", 0], ["concern_level", "emergency_adjudicated"], ["lifecycle", "deleted"],
  ["source.source_type", "independently_validated"], ["source.object_id", "a".repeat(129)],
  ["programme.object_id", null], ["evidence_graph.revision", -1],
  ["observation.missingness", "fabricated"], ["observation.adherence", "measured"],
  ["observation.reason_code", false], ["observation.affects_prespecified_endpoint", "false"],
];
for (const [path, replacement] of findingFaults) it(`refuses actual finding response corruption ${path}:${String(replacement).slice(0, 16)}`, async () => {
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).endsWith("/evidence-findings/finding.alice.0")) return response;
    let body = await response.json();
    if (!path) body = replacement;
    else {
      const parts = path.split("."); let target = body;
      for (const key of parts.slice(0, -1)) target = target[key];
      target[parts.at(-1)!] = replacement;
    }
    return new Response(JSON.stringify(body), { status: response.status });
  };
  await expect(client().get("finding.alice.0")).rejects.toThrow("Invalid evidence findings response");
});

it("admits nullable fields and every descriptive kind from actual owner writes", async () => {
  const c = client(), original = await c.get("finding.alice.0"), base = parseContent(original);
  const allKinds = ["null_result", "worsening_observation", "intolerance_report", "non_adherence", "device_artifact", "subgroup_difference", "protocol_deviation", "contradictory_replication", "withdrawal", "safety_signal"] as const;
  for (const kind of allKinds) {
    const row = await c.create({ ...base, kind, finding_id: null, idempotency_key: crypto.randomUUID(),
      programme: null, protocol: null, qualification: null, setup: null, delivery_receipt: null, outcome_registry: null, claim: null,
      contradicts_finding_id: kind === "contradictory_replication" ? original.finding_id : null,
      observation: { ...base.observation, adherence: kind === "non_adherence" ? "non_adherent" : "not_applicable", unit: null, expected_category: null, observed_category: null, affects_prespecified_endpoint: false } });
    expect(row.kind).toBe(kind); expect(row.claim).toBeNull(); expect(row.observation.unit).toBeNull();
  }
});

it("bounds an actual oversized owned graph response without accepting or truncating it", async () => {
  selectAccount(1); const owner = (await actualJson("/api/v1/auth/me") as { id: string }).id;
  const metadata = Object.fromEntries(Array.from({ length: 16 }, (_v, index) => ["synthetic_" + index, "x".repeat(128)]));
  const objects = Array.from({ length: 256 }, (_v, index) => ({ object_id: "source." + index, kind: "measure", version: "v1", state: "present", digest: "sha256:" + "a".repeat(64), recorded_at: "2026-10-02T00:00:00Z", metadata }));
  for (let index = 0; index < 20; index += 1) await actualJson("/api/v1/evidence-graphs", JSON.stringify({ subject_id: "synthetic-large-subject", idempotency_key: crypto.randomUUID(), purpose_id: "synthetic_large_read_boundary", objects, relations: [] }));
  await expect(client(owner).graphs()).rejects.toThrow("exceeds the read limit");
});

type ResponseBody = Record<string, unknown>[] & {
  [key: string]: unknown;
  graph: Record<string, unknown> & { objects: Record<string, unknown>[] };
  cells: Record<string, unknown>[];
};
type ResponseFault = [string, string, (body: ResponseBody) => unknown];
const responseFaults: ResponseFault[] = [
  ["duplicate findings", "list", (body) => [body[0], body[0]]],
  ["empty history", "history", () => []],
  ["history order", "history", (body) => [...body].reverse()],
  ["history digest", "history", (body) => { body[1].previous_revision_sha256 = "sha256:" + "f".repeat(64); return body; }],
  ["history MAC", "history", (body) => { body[1].previous_revision_mac = "f".repeat(64); return body; }],
  ["graph schema", "graph", (body) => { body.graph.schema = "future"; return body; }],
  ["graph conclusion", "graph", (body) => { body.graph.causal_conclusion = "inferred"; return body; }],
  ["graph identity", "graph", (body) => { body.graph.graph_id = "foreign"; return body; }],
  ["missing source digest", "graph", (body) => { body.graph.objects[0].state = "missing"; return body; }],
  ["empty sources", "graph", (body) => { body.graph.objects = []; return body; }],
  ["duplicate sources", "graph", (body) => { body.graph.objects.push(body.graph.objects[0]); return body; }],
  ["duplicate graphs", "graphs", (body) => [body[0], body[0]]],
  ["proposal mutation authority", "impact", (body) => { body.mutation_authority = "automatic"; return body; }],
  ["oversized proposal IDs", "impact", (body) => { body.finding_ids = Array(5001).fill("finding.synthetic"); return body; }],
  ["invalid proportion", "aggregate", (body) => { body.cells[0].proportion = 2; return body; }],
  ["disclosed suppressed count", "aggregate", (body) => { body.cells.find((cell) => cell.suppressed)!.finding_count = 1; return body; }],
  ["visible count missing", "aggregate", (body) => { body.cells.find((cell) => !cell.suppressed)!.finding_count = null; return body; }],
  ["visible subject threshold", "aggregate", (body) => { body.cells.find((cell) => !cell.suppressed)!.distinct_subjects = 1; return body; }],
  ["visible subject count", "aggregate", (body) => { body.cells.find((cell) => !cell.suppressed)!.distinct_subjects = 6; return body; }],
  ["visible total missing", "aggregate", (body) => { body.total_findings = null; return body; }],
  ["visible subjects missing", "aggregate", (body) => { body.total_distinct_subjects = null; return body; }],
  ["visible count exceeds total", "aggregate", (body) => { body.cells.find((cell) => !cell.suppressed)!.finding_count = 11; return body; }],
  ["visible subjects exceed total", "aggregate", (body) => { body.total_distinct_subjects = 5; body.cells.find((cell) => !cell.suppressed)!.finding_count = 6; body.cells.find((cell) => !cell.suppressed)!.distinct_subjects = 6; return body; }],
  ["invalid aggregate suppression", "aggregate", (body) => { body.suppressed = true; return body; }],
  ["invalid aggregate total", "aggregate", (body) => { body.total_distinct_subjects = 11; return body; }],
  ["integrity identity", "integrity", (body) => { body.finding_id = "foreign"; return body; }],
  ["integrity failure", "integrity", (body) => { body.valid = false; return body; }],
  ["export identity", "export", (body) => { body.finding_id = "foreign"; return body; }],
];
for (const [label, operation, corrupt] of responseFaults) it(`rejects ${label} through actual HTTP admission`, async () => {
  if (operation === "aggregate") selectAccount(2);
  const owner = (await actualJson("/api/v1/auth/me") as { id: string }).id;
  const graph = (await actualJson("/api/v1/evidence-graphs") as { graph: { graph_id: string } }[])[0].graph.graph_id;
  const c = client(owner);
  const paths: Record<string, string> = { list: "/evidence-findings?", history: "/finding.explicit-lifecycle/history", graph: "/evidence-graphs/" + graph, graphs: "/evidence-graphs?", impact: "/impact-summary?", aggregate: "/aggregate", integrity: "/finding.alice.0/integrity", export: "/finding.alice.0/export" };
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).includes(paths[operation])) return response;
    return new Response(JSON.stringify(corrupt(await response.json() as ResponseBody)), { status: response.status });
  };
  const requests: Record<string, () => Promise<unknown>> = { list: () => c.list("", "", 100), history: () => c.history("finding.explicit-lifecycle"), graph: () => c.graph(graph), graphs: () => c.graphs(), impact: () => c.impact(""), aggregate: () => c.aggregate(), integrity: () => c.integrity("finding.alice.0"), export: () => c.export("finding.alice.0") };
  await expect(requests[operation]()).rejects.toThrow("Invalid evidence findings response");
});

it("rejects invalid server dates, empty bodies and malformed JSON without accepting a partial value", async () => {
  const c = client();
  for (const body of [null, "{", JSON.stringify({ ...await actualJson("/api/v1/evidence-findings/finding.alice.0") as object, occurred_at: "2026-10-02T99:00:00Z" })]) {
    globalThis.fetch = async (input, init) => { const response = await runtimeFetch(input, init); return String(input).includes("/finding.alice.0") ? new Response(body, { status: response.status }) : response; };
    await expect(c.get("finding.alice.0")).rejects.toThrow();
  }
});

it("rejects a forged lifecycle receipt after a real committed correction", async () => {
  const c = client(), original = await c.get("finding.alice.0");
  const created = await c.create({ ...parseContent(original), finding_id: null, idempotency_key: crypto.randomUUID() });
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).endsWith("/revisions")) return response;
    const body = await response.json(); body.lifecycle = "active";
    return new Response(JSON.stringify(body), { status: response.status });
  };
  await expect(c.revise(created.finding_id, { ...parseContent(created), observation: { ...created.observation, reason_code: "real_successor" }, correction_reason: "explicit_change", expected_revision: 1, expected_sha256: created.finding_sha256 })).rejects.toThrow("mutation receipt");
});

it("rejects an actual in-flight authentication response after explicit cancellation", async () => {
  const control = new AbortController();
  globalThis.fetch = async (input, init) => { const response = await runtimeFetch(input, init); control.abort(); return response; };
  await expect(client(account, control.signal).list("", "", 100)).rejects.toThrow();
});

it("refuses a changed lineage after receiving actual bytes and during reader cleanup", async () => {
  for (const stage of ["read", "cancel"]) {
    localStorage.removeItem(SESSION_EPOCH_KEY); const c = client();
    globalThis.fetch = async (input, init) => {
      const response = await runtimeFetch(input, init), body = response.body!, reader = body.getReader.bind(body);
      body.getReader = (() => {
        const actual = reader();
        const read = actual.read.bind(actual), cancel = actual.cancel.bind(actual);
        actual.read = async () => { const part = await read(); if (stage === "read" && part.done) localStorage.setItem(SESSION_EPOCH_KEY, "changed"); return part; };
        actual.cancel = async () => { if (stage === "cancel") localStorage.setItem(SESSION_EPOCH_KEY, "changed"); return cancel(); };
        return actual;
      }) as typeof body.getReader;
      return response;
    };
    await expect(c.list("", "", 100)).rejects.toThrow("account changed");
  }
});

it("applies the real fifteen-second deadline to an interrupted actual response body", async () => {
  let released = false;
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    if (!String(input).includes("evidence-findings?")) return response;
    const actual = response.body!.getReader();
    return new Response(new ReadableStream<Uint8Array>({
      async pull(controller) { const part = await actual.read(); if (!part.done) controller.enqueue(part.value); },
      async cancel() { await actual.cancel(); actual.releaseLock(); released = true; },
    }), { status: response.status });
  };
  await expect(client().list("", "", 100)).rejects.toThrow();
  expect(released).toBe(true);
});

it("prevents new unaddressable IDs while honestly refusing a real legacy slash ID", async () => {
  const c = client(), original = await c.get("finding.alice.0");
  const legacy = await actualJson("/api/v1/evidence-findings", JSON.stringify({ ...parseContent(original), finding_id: "finding.legacy/path", idempotency_key: crypto.randomUUID() })) as Finding;
  expect(legacy.finding_id).toBe("finding.legacy/path");
  await expect(c.get(legacy.finding_id)).rejects.toThrow(refusalText(404));
  const reserved = await actualJson("/api/v1/evidence-findings", JSON.stringify({ ...parseContent(original), finding_id: "aggregate", idempotency_key: crypto.randomUUID() })) as Finding;
  expect(reserved.finding_id).toBe("aggregate");
  await expect(c.get(reserved.finding_id)).rejects.toThrow("Invalid evidence findings response");
  let requests = 0;
  globalThis.fetch = async (input, init) => { requests += 1; return runtimeFetch(input, init); };
  for (const finding_id of ["finding.invalid/path", ".", "..", "aggregate", "impact-summary"]) {
    await expect(c.create({ ...parseContent(original), finding_id, idempotency_key: crypto.randomUUID() })).rejects.toThrow("cannot be addressed");
  }
  expect(requests).toBe(0);
});
