// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session history against the listening server

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { SessionHistoryPanel } from "@/components/SessionHistoryPanel";
import { afterEach, beforeEach, expect, it } from "vitest";
import { selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { api } from "../api";
import { deliveryEvent } from "../session-delivery-events";

beforeEach(() => startRuntime("tests/e2e/serve_listening_session_runtime.py"), 120_000);
afterEach(async () => { cleanup(); await stopRuntime(); }, 120_000);

/** Compile the listening account's registered candidate with its current profiles. */
async function compileSession() {
  const [candidate] = await api.constraintCandidates();
  const profile = await api.privacySovereignty();
  if (!profile.body_and_sensory_profile || !profile.context_profile) {
    throw new Error("The listening account needs both registered profiles");
  }
  const command = {
    programme_id: candidate.programme_id,
    programme_version: candidate.programme_version,
    expected_profile_revision: profile.body_and_sensory_profile.current_revision,
    context_revision: profile.context_profile.current_revision,
    device_id: candidate.device_id,
    compile_at: new Date().toISOString(),
    user_stop_active: false,
    contraindication_refs: [],
    candidate_ids: [candidate.candidate_id],
  };
  const result = await api.compileRegisteredConstraints(command);
  return { command, result, candidate };
}

/** Bind a fresh delivery receipt to the same setup for each independent session. */
async function startReceipt({ command, result }: Awaited<ReturnType<typeof compileSession>>, key: string) {
  const { ir, ir_sha256 } = result.compilation;
  const { receipt_id } = await api.createDeliveryReceipt({
    idempotency_key: `history-receipt-${key}`,
    ir_id: ir.ir_id,
    ir_digest: `sha256:${ir_sha256}`,
    expected_channel_ids: ir.channels.map((channel) => channel.channel_id),
  });
  return {
    idempotency_key: `history-original-${key}`,
    receipt_id,
    command,
    expected_constraint_sha256: result.constraint_sha256,
    expected_ir_sha256: ir_sha256,
  };
}

/** Submit each compiler checkpoint to the delivery service before retaining history. */
async function recordCheckpoints(
  { result }: Awaited<ReturnType<typeof compileSession>>, receiptId: string, key: string,
) {
  for (const [index, channel] of result.compilation.ir.channels.entries()) {
    await api.appendDeliveryEvent(receiptId, deliveryEvent(
      "compiled", channel.channel_id, result.capability_id, `compiled-${key}-${index}`, Date.parse(result.compile_at),
    ));
  }
}

it("requires every compiler checkpoint and stores one private original across retries", async () => {
  const session = await compileSession();
  const { candidate, result } = session;
  const { ir_sha256 } = result.compilation;
  const request = await startReceipt(session, "original");
  const { receipt_id } = request;
  await expect(api.createSessionHistory(request)).rejects.toMatchObject({
    status: 409, message: "receipt lacks complete compiler checkpoints",
  });
  expect((await api.sessionHistory()).items).toEqual([]);

  await recordCheckpoints(session, receipt_id, "original");
  const otherDigest = (ir_sha256.startsWith("0") ? "1" : "0") + ir_sha256.slice(1);
  await expect(api.createSessionHistory({ ...request, expected_ir_sha256: otherDigest }))
    .rejects.toMatchObject({ status: 409, message: "IR digest does not match server result" });
  expect((await api.sessionHistory()).items).toEqual([]);

  const original = await api.createSessionHistory(request);
  expect(original).toMatchObject({
    receipt_id, candidate_id: candidate.candidate_id, data_label: "original",
    constraint_sha256: result.constraint_sha256, ir_sha256, revision: 1,
  });
  expect(await api.createSessionHistory(request)).toEqual(original);
  expect((await api.sessionHistory()).items).toEqual([original]);

  selectAccount(1);
  expect((await api.sessionHistory()).items).toEqual([]);
  await expect(api.createSessionHistory(request)).rejects.toMatchObject({
    status: 404, message: `constraint candidate not found: ${candidate.candidate_id}`,
  });
  expect((await api.sessionHistory()).items).toEqual([]);
}, 30_000);

it("loads the next page and refreshes after another tab deletes a listed session", async () => {
  const owner = await api.me();
  const session = await compileSession();
  const retained = new Set<string>();
  for (let n = 0; n < 21; n++) {
    const key = String(n);
    const request = await startReceipt(session, key);
    await recordCheckpoints(session, request.receipt_id, key);
    retained.add((await api.createSessionHistory(request)).history_id);
  }
  expect(retained.size).toBe(21);
  render(createElement(SessionHistoryPanel, { ownerId: owner.id }));
  const older = await screen.findByRole("button", { name: "Load older records" });
  expect(screen.getAllByRole("article")).toHaveLength(20);
  fireEvent.click(older);
  await waitFor(() => expect(older).not.toBeInTheDocument());
  const rows = screen.getAllByRole("article");
  expect(rows.map((row) => row.id).sort()).toEqual([...retained].sort());

  const stale = rows[0];
  const replay = within(stale).getByRole("button", { name: "Reconstruct safely" });
  expect(replay).toBeEnabled();
  await api.deleteSessionHistory(stale.id, 1, "history-remove-in-other-tab");
  fireEvent.click(replay);
  expect(await screen.findByRole("alert")).toBeVisible();
  await waitFor(() => expect(stale).not.toBeInTheDocument());
  retained.delete(stale.id);
  expect(screen.getAllByRole("article").map((row) => row.id).sort()).toEqual([...retained].sort());
  expect(screen.queryByRole("button", { name: "Load older records" })).toBeNull();
}, 60_000);
