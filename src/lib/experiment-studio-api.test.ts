// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed Experiment Studio client tests

import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
const fetcher = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ authenticatedJson: request, authenticatedFetch: fetcher }));

import { createHash } from "node:crypto";
import {
  allocationMatchesCommitment,
  armNames,
  experimentStudioApi,
  type StudyCreateInput,
  type StudyProtocol,
} from "./experiment-studio-api";

beforeEach(() => {
  request.mockReset();
  fetcher.mockReset();
});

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

describe("double-blind studies", () => {
  const blinded = {
    audio: { carrier_hz: 200, beat_hz: 10, session_minutes: 20 },
    allocation_commitment_sha256: createHash("sha256")
      .update(JSON.stringify({ conditions: ["B", "A"], nonce: "c".repeat(64) }))
      .digest("hex"),
  } as unknown as StudyProtocol;

  it("issues today's ticket and confirms the playback", async () => {
    request.mockResolvedValueOnce({ ticket_id: "t" }).mockResolvedValueOnce({ ticket_id: "t" });
    await experimentStudioApi.playbackTicket("study/one", 3);
    await experimentStudioApi.confirmPlayback("study/one", 3, { ticket_id: "t", listened_seconds: 90 });
    expect(request).toHaveBeenNthCalledWith(
      1,
      "/api/v1/self-tracking-studies/study%2Fone/periods/3/playback-ticket",
      { method: "POST" },
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      "/api/v1/self-tracking-studies/study%2Fone/periods/3/playback",
      { method: "POST", body: JSON.stringify({ ticket_id: "t", listened_seconds: 90 }) },
    );
  });

  it("fetches the concealed sound and reports a refusal by its detail or status", async () => {
    fetcher.mockResolvedValueOnce(new Response("RIFF", { status: 200 }));
    const loaded = await experimentStudioApi.blindedAudio("study/one", 3, "t/x");
    expect(await loaded.text()).toBe("RIFF");
    expect(fetcher).toHaveBeenCalledWith(
      "/api/v1/self-tracking-studies/study%2Fone/periods/3/blinded-audio?ticket=t%2Fx",
    );
    fetcher.mockResolvedValueOnce(
      Response.json({ detail: "the ticket does not open this period today" }, { status: 409 }),
    );
    await expect(experimentStudioApi.blindedAudio("s", 1, "t")).rejects.toThrow(
      "the ticket does not open this period today",
    );
    fetcher.mockResolvedValueOnce(new Response("down", { status: 503 }));
    await expect(experimentStudioApi.blindedAudio("s", 1, "t")).rejects.toThrow("The session sound could not be loaded. The server cannot answer at the moment.");
    fetcher.mockResolvedValueOnce(Response.json({ detail: 7 }, { status: 500 }));
    await expect(experimentStudioApi.blindedAudio("s", 1, "t")).rejects.toThrow("The session sound could not be loaded. The server cannot answer at the moment.");
  });

  it("names the arms of either design", () => {
    expect(armNames(blinded)).toEqual({ a: "Active 10 Hz beat on 200 Hz", b: "matched sham" });
    const open = { programme_a: { name: "Calm" }, programme_b: { name: "Focus" } } as unknown as StudyProtocol;
    expect(armNames(open)).toEqual({ a: "Calm", b: "Focus" });
    expect(armNames({} as StudyProtocol)).toEqual({ a: "Programme A", b: "Programme B" });
  });

  it("checks a revealed allocation against the commitment fixed at creation", async () => {
    await expect(
      allocationMatchesCommitment(blinded, { conditions: ["B", "A"], nonce: "c".repeat(64) }),
    ).resolves.toBe(true);
    await expect(
      allocationMatchesCommitment(blinded, { conditions: ["A", "B"], nonce: "c".repeat(64) }),
    ).resolves.toBe(false);
  });
});
