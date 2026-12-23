// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session history against the listening server

import { afterAll, beforeAll, expect, it } from "vitest";
import { selectAccount, startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { api } from "../api";
import { deliveryEvent } from "../session-delivery-events";

beforeAll(() => startRuntime("tests/e2e/serve_listening_session_runtime.py"), 120_000);
afterAll(stopRuntime, 120_000);

it("requires every compiler checkpoint and stores one private original across retries", async () => {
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
  const { ir, ir_sha256 } = result.compilation;
  const { receipt_id } = await api.createDeliveryReceipt({
    idempotency_key: "history-receipt",
    ir_id: ir.ir_id,
    ir_digest: `sha256:${ir_sha256}`,
    expected_channel_ids: ir.channels.map((channel) => channel.channel_id),
  });
  const request = {
    idempotency_key: "history-original",
    receipt_id,
    command,
    expected_constraint_sha256: result.constraint_sha256,
    expected_ir_sha256: ir_sha256,
  };
  await expect(api.createSessionHistory(request)).rejects.toMatchObject({
    status: 409, message: "receipt lacks complete compiler checkpoints",
  });
  expect((await api.sessionHistory()).items).toEqual([]);

  for (const [index, channel] of ir.channels.entries()) {
    await api.appendDeliveryEvent(receipt_id, deliveryEvent(
      "compiled", channel.channel_id, result.capability_id, `compiled-${index}`, Date.parse(result.compile_at),
    ));
  }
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
