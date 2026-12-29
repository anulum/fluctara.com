// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actuation Intent and Intervention IR Contract Tests

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import fixtures from "./fixtures/actuation-contract-v1-examples.json";
import {
  ACTUATION_INTENT_SCHEMA_V1,
  INTERVENTION_IR_SCHEMA_V1,
  canonicalActuationJson,
  isActuationIntent,
  isInterventionIR,
  parseActuationContract,
  unsupportedModalities,
} from "./actuation-contract";

function copyFixture(index: number): Record<string, unknown> {
  return structuredClone(fixtures[index]) as Record<string, unknown>;
}

function channels(value: Record<string, unknown>): Array<Record<string, unknown>> {
  return value.channels as Array<Record<string, unknown>>;
}

function channel(value: Record<string, unknown>, modality: string): Record<string, unknown> {
  return channels(value).find((item) => item.modality_id === modality)!;
}

describe("actuation contract", () => {
  it("matches the backend's Python and Rust examples byte for byte", () => {
    const backend = resolve(process.env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
    const source = readFileSync(resolve(backend, "tests/fixtures/actuation_contract_v1_examples.json"));
    const copy = readFileSync("src/lib/fixtures/actuation-contract-v1-examples.json");
    expect(copy.equals(source), "Refresh the actuation examples from the backend as in docs/development.md").toBe(true);
  });

  it("round-trips the shared multimodal fixtures", () => {
    const intent = parseActuationContract(copyFixture(0));
    const intervention = parseActuationContract(copyFixture(1));
    expect(intent.schema).toBe(ACTUATION_INTENT_SCHEMA_V1);
    expect(intervention.schema).toBe(INTERVENTION_IR_SCHEMA_V1);
    expect(parseActuationContract(canonicalActuationJson(intent))).toEqual(intent);
    expect(parseActuationContract(canonicalActuationJson(intervention))).toEqual(intervention);
    expect(isActuationIntent(intent)).toBe(true);
    expect(isInterventionIR(intervention)).toBe(true);
  });

  it("preserves but does not upgrade the future modality", () => {
    const intent = parseActuationContract(copyFixture(0));
    if (intent.contract_type !== "actuation_intent") throw new Error("fixture mismatch");
    expect(unsupportedModalities(intent)).toEqual(["olfactory_future"]);
    expect(intent.fixture_revision).toBe(1);
  });

  it("rejects unknown live output and unknown live limits", () => {
    const liveFuture = copyFixture(1);
    channel(liveFuture, "olfactory_future").delivery_mode = "live_output";
    expect(() => parseActuationContract(liveFuture)).toThrow(/live output requires/);

    const unknownLimit = copyFixture(1);
    const limits = channel(unknownLimit, "audio_air").limits as Array<Record<string, unknown>>;
    limits[0].certainty = "unknown";
    expect(() => parseActuationContract(unknownLimit)).toThrow(/live output requires/);
  });

  it("rejects invalid active sensing and electrical placement", () => {
    const active = copyFixture(0);
    channel(active, "active_sensing").emitted_energy_modality_id = null;
    expect(() => parseActuationContract(active)).toThrow(/active sensing/);

    const electrical = copyFixture(0);
    const site = channel(electrical, "electrical_surface").site as Record<string, unknown>;
    site.placement = "transthoracic";
    expect(() => parseActuationContract(electrical)).toThrow(/electrical surface/);
  });

  it("rejects schedule, route, coupling, and safe-integer violations", () => {
    const overlap = copyFixture(1);
    const audioSegments = channel(overlap, "audio_air").segments as Array<Record<string, unknown>>;
    audioSegments.push({ ...structuredClone(audioSegments[0]), segment_id: "overlap", offset_ns: 1 });
    expect(() => parseActuationContract(overlap)).toThrow(/overlap/);

    const duplicateRoute = copyFixture(1);
    const audioRoute = channel(duplicateRoute, "audio_air").route as Record<string, unknown>;
    const visualRoute = channel(duplicateRoute, "visual_display").route as Record<string, unknown>;
    visualRoute.device_profile_id = audioRoute.device_profile_id;
    visualRoute.actuator_id = audioRoute.actuator_id;
    visualRoute.physical_channel_ids = ["left"];
    expect(() => parseActuationContract(duplicateRoute)).toThrow(/endpoints/);

    const coupling = copyFixture(1);
    const groups = coupling.coupling_groups as Array<Record<string, unknown>>;
    groups[0].combination_profile_id = null;
    expect(() => parseActuationContract(coupling)).toThrow(/mixed coupling/);

    const unsafeInteger = copyFixture(0);
    unsafeInteger.duration_ns = Number.MAX_SAFE_INTEGER + 1;
    expect(() => parseActuationContract(unsafeInteger)).toThrow(/safe integer/);
  });

  it("rejects nested drift and excessive extensions", () => {
    const nestedDrift = copyFixture(0);
    const site = channel(nestedDrift, "audio_air").site as Record<string, unknown>;
    site.future = true;
    expect(() => parseActuationContract(nestedDrift)).toThrow(/unknown field/);

    const excessive = copyFixture(0);
    let nested: unknown = 0;
    for (let index = 0; index < 9; index += 1) nested = { nested };
    excessive.future = nested;
    expect(() => parseActuationContract(excessive)).toThrow(/complexity/);
  });
});
