// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed Experiment Studio client tests

import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ authenticatedJson: request }));

import { experimentStudioApi, type StudyCreateInput } from "./experiment-studio-api";

beforeEach(() => request.mockReset());

describe("experimentStudioApi", () => {
  it("loads only exact active versions with a qualified matching claim", async () => {
    request
      .mockResolvedValueOnce([
        { programme_id: "programme.a", title: "A" },
        { programme_id: "programme/b", title: "B" },
      ])
      .mockResolvedValueOnce([
        {
          qualification_id: "qualification.a",
          status: "qualified",
          target: { protocol_id: "programme.a", protocol_version: "1" },
        },
        {
          qualification_id: "qualification.draft",
          status: "draft",
          target: { protocol_id: "programme/b", protocol_version: "1" },
        },
      ])
      .mockResolvedValueOnce([{ registry_id: "registry", outcomes: [], analyses: [] }])
      .mockResolvedValueOnce([
        { programme_id: "programme.a", version: "1", name: "A", lifecycle: "active" },
        { programme_id: "programme.a", version: "0", name: "Old", lifecycle: "withdrawn" },
      ])
      .mockResolvedValueOnce([
        { programme_id: "programme/b", version: "1", name: "B", lifecycle: "active" },
      ]);

    const result = await experimentStudioApi.prerequisites();
    expect(result.programmes).toEqual([
      expect.objectContaining({ name: "A", qualification_id: "qualification.a" }),
    ]);
    expect(request).toHaveBeenNthCalledWith(
      5,
      "/api/v1/programmes/programme%2Fb/versions",
    );
  });

  it("calls every study lifecycle surface with encoded identifiers", async () => {
    request.mockResolvedValue({ ok: true });
    const input = { title: "Study" } as StudyCreateInput;
    await experimentStudioApi.listStudies();
    await experimentStudioApi.createStudy(input);
    await experimentStudioApi.getStudy("study/a");
    await experimentStudioApi.nextAssignment("study/a");
    await experimentStudioApi.recordObservation("study/a", 2, {
      protocol_sha256: "a".repeat(64),
      adherence: 1,
      outcome_value: 4,
    });
    await experimentStudioApi.addEvent("study/a", {
      protocol_sha256: "a".repeat(64),
      kind: "deviation",
      description: "Late",
    });
    await experimentStudioApi.analysis("study/a");
    await experimentStudioApi.exportStudy("study/a");

    expect(request).toHaveBeenNthCalledWith(1, "/api/v1/self-tracking-studies");
    expect(request).toHaveBeenNthCalledWith(
      2,
      "/api/v1/self-tracking-studies",
      { method: "POST", body: JSON.stringify(input) },
    );
    expect(request).toHaveBeenNthCalledWith(
      3,
      "/api/v1/self-tracking-studies/study%2Fa",
    );
    expect(request.mock.calls[4][0]).toContain("/periods/2/observation");
    expect(request.mock.calls[5][0]).toContain("/events");
    expect(request.mock.calls[6][0]).toContain("/analysis");
    expect(request.mock.calls[7][0]).toContain("/export");
  });
});
