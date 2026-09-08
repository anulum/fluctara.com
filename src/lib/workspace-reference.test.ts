// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Workspace reference consumer tests
import { describe, expect, it } from "vitest";
import fixture from "../../tests/fixtures/workspace-reference.json";
import { parseWorkspaceInspection, parseWorkspaceReference } from "./workspace-reference";

describe("workspace reference wire boundary", () => {
  it("preserves the real API response, immutable identity and nanosecond precision", () => {
    const actual = parseWorkspaceInspection(fixture);
    expect(actual).toEqual(fixture);
    expect(Object.isFrozen(actual.reference)).toBe(true);
    expect(Object.isFrozen(actual)).toBe(true);
    const long = parseWorkspaceInspection({ ...fixture, duration_ns: "9007199254740993123" });
    expect(long.duration_ns).toBe("9007199254740993123");
  });
  it.each([null, [], {}, { ...fixture.reference, extra: true },
    { ...fixture.reference, schema_version: "unknown" }, { ...fixture.reference, authority: "toString" },
    { ...fixture.reference, id: "" }, { ...fixture.reference, version: 1 },
    { ...fixture.reference, sha256: "SHA256:invalid" }, { ...fixture.reference, kind: "render" },
  ])("rejects unsupported pointer %j", (value) => {
    expect(() => parseWorkspaceReference(value)).toThrow();
  });
  it.each(["0", "01", "1.5", "9007199254740992", "١", "latest"])("refuses ambiguous project revision %s", (version) => {
    expect(() => parseWorkspaceReference({ ...fixture.reference, authority: "cosmic-lab", kind: "project", version })).toThrow();
  });
  it("accepts exact project and original-render identities without upgrading their authority", () => {
    const project = { ...fixture.reference, authority: "cosmic-lab", kind: "project", version: "2" };
    expect(parseWorkspaceInspection({ ...fixture, reference: project, artifact: "exploration_revision", duration_ns: null }).reference.version).toBe("2");
    const render = { ...fixture.reference, authority: "session-history", kind: "render", version: "1" };
    expect(parseWorkspaceInspection({ ...fixture, reference: render, artifact: "compiled_ir" }).execution_authorised).toBe(false);
    expect(() => parseWorkspaceReference({ ...render, version: "2" })).toThrow();
  });
  it.each([
    { schema_version: "unknown" }, { execution_authorised: true }, { execution_authorised: 0 },
    { artifact: "compiled_ir" }, { lifecycle: "deleted" }, { duration_ns: null },
    { duration_ns: 100 }, { duration_ns: "0" }, { duration_ns: "01" },
  ])("refuses inconsistent inspection metadata %j", (change) => {
    expect(() => parseWorkspaceInspection({ ...fixture, ...change })).toThrow();
  });
  it("retains source withdrawal while refusing impossible private-record lifecycle", () => {
    for (const lifecycle of ["withdrawn", "superseded"]) {
      expect(parseWorkspaceInspection({ ...fixture, lifecycle }).lifecycle).toBe(lifecycle);
      expect(() => parseWorkspaceInspection({ ...fixture, lifecycle, artifact: "exploration_revision", duration_ns: null,
        reference: { ...fixture.reference, authority: "cosmic-lab", kind: "project", version: "1" } })).toThrow();
    }
  });
});
