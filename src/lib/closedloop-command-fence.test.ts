// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the command-generation fence of one /ws/closedloop socket
import { describe, expect, it } from "vitest";
import { ClosedLoopCommandFence } from "./closedloop-command-fence";

const LIVE = true;

function acknowledgeRequest(fence: ClosedLoopCommandFence, hz: number, generation: number) {
  const decision = fence.proposed(hz, generation, LIVE);
  if (decision.kind !== "acknowledge") throw new Error(`expected an acknowledgement, got ${decision.kind}`);
  return decision.request;
}

describe("ClosedLoopCommandFence", () => {
  it("applies an untagged frame directly and asks before applying a tagged one", () => {
    const fence = new ClosedLoopCommandFence();
    expect(fence.proposed(7.5, undefined, LIVE)).toEqual({ kind: "apply", targetHz: 7.5 });
    expect(fence.proposed(8, 3, LIVE)).toEqual({
      kind: "acknowledge",
      request: { action: "command_ack", command_generation: 3, command_id: 1, target_hz: 8 },
    });
    expect(fence.acknowledged({ accepted: true, command_generation: 3, command_id: 1 }, LIVE)).toBe(8);
  });

  it("ignores every proposal while the run is not wanted", () => {
    const fence = new ClosedLoopCommandFence();
    expect(fence.proposed(8, 3, false)).toEqual({ kind: "ignore" });
    fence.started(3, false);
    // Nothing was adopted, so generation 4 may still become the live one.
    expect(fence.proposed(9, 4, LIVE).kind).toBe("acknowledge");
  });

  it("adopts the started generation and ignores proposals of any other", () => {
    const fence = new ClosedLoopCommandFence();
    fence.started(5, LIVE);
    expect(fence.proposed(8, 4, LIVE)).toEqual({ kind: "ignore" });
    expect(fence.proposed(8, 6, LIVE)).toEqual({ kind: "ignore" });
    expect(fence.proposed(8, 5, LIVE).kind).toBe("acknowledge");
    // A started frame without a generation changes nothing.
    fence.started(undefined, LIVE);
    expect(fence.proposed(9, 5, LIVE).kind).toBe("acknowledge");
  });

  it("adopts the generation of the first tagged proposal when no started frame came", () => {
    const fence = new ClosedLoopCommandFence();
    expect(acknowledgeRequest(fence, 10, 6).command_id).toBe(1);
    expect(fence.proposed(11, 7, LIVE)).toEqual({ kind: "ignore" });
  });

  it("refuses fail-closed: any reply but accepted true drops the generation's proposals", () => {
    const fence = new ClosedLoopCommandFence();
    fence.started(3, LIVE);
    const first = acknowledgeRequest(fence, 7.25, 3);
    expect(
      fence.acknowledged({ accepted: "yes", command_generation: 3, command_id: first.command_id }, LIVE),
    ).toBeNull();
    expect(
      fence.acknowledged({ accepted: true, command_generation: 3, command_id: first.command_id }, LIVE),
    ).toBeNull();
    // The refused generation stays fenced: neither its proposals nor its started frame return.
    expect(fence.proposed(8, 3, LIVE)).toEqual({ kind: "ignore" });
    fence.started(2, LIVE);
    expect(fence.proposed(8, 2, LIVE)).toEqual({ kind: "ignore" });
  });

  it("keeps proposals of a newer generation when an older one is refused", () => {
    const fence = new ClosedLoopCommandFence();
    acknowledgeRequest(fence, 6, 4);
    fence.started(5, LIVE);
    const newer = acknowledgeRequest(fence, 9, 5);
    expect(fence.acknowledged({ accepted: false, command_generation: 4 }, LIVE)).toBeNull();
    expect(
      fence.acknowledged({ accepted: true, command_generation: 5, command_id: newer.command_id }, LIVE),
    ).toBe(9);
  });

  it("ignores an accepted reply that names no generation, another generation, or arrives after the run", () => {
    const fence = new ClosedLoopCommandFence();
    fence.started(3, LIVE);
    acknowledgeRequest(fence, 9, 3);
    expect(fence.acknowledged({ accepted: true, command_id: 1 }, LIVE)).toBeNull();
    expect(fence.acknowledged({ accepted: true, command_generation: 4, command_id: 1 }, LIVE)).toBeNull();
    expect(fence.acknowledged({ accepted: true, command_generation: 3, command_id: 1 }, false)).toBeNull();
    // The proposal is still pending and applies once the run is wanted.
    expect(fence.acknowledged({ accepted: true, command_generation: 3, command_id: 1 }, LIVE)).toBe(9);
  });

  it("matches a reply by command_id, or by generation and target when it names none", () => {
    const fence = new ClosedLoopCommandFence();
    fence.started(4, LIVE);
    acknowledgeRequest(fence, 8, 4);
    acknowledgeRequest(fence, 9, 4);
    // A reply for a command never sent changes nothing.
    expect(fence.acknowledged({ accepted: true, command_generation: 4, command_id: 99 }, LIVE)).toBeNull();
    expect(fence.acknowledged({ accepted: true, command_generation: 4, target_hz: 9 }, LIVE)).toBe(9);
    // The reply's own target wins; without one, the proposal's target applies.
    expect(fence.acknowledged({ accepted: true, command_generation: 4, target_hz: 8.5 }, LIVE)).toBeNull();
    const third = acknowledgeRequest(fence, 10, 4);
    expect(
      fence.acknowledged({ accepted: true, command_generation: 4, command_id: third.command_id }, LIVE),
    ).toBe(10);
  });

  it("never lets a late reply for an older proposal undo a newer applied beat", () => {
    const fence = new ClosedLoopCommandFence();
    fence.started(4, LIVE);
    const older = acknowledgeRequest(fence, 7.5, 4);
    const newer = acknowledgeRequest(fence, 10.5, 4);
    expect(
      fence.acknowledged({ accepted: true, command_generation: 4, command_id: newer.command_id }, LIVE),
    ).toBe(10.5);
    expect(
      fence.acknowledged({ accepted: true, command_generation: 4, command_id: older.command_id }, LIVE),
    ).toBeNull();
  });

  it("starts over on reset, as a new socket must", () => {
    const fence = new ClosedLoopCommandFence();
    fence.started(9, LIVE);
    acknowledgeRequest(fence, 5, 9);
    fence.acknowledged({ accepted: false, command_generation: 12 }, LIVE);
    expect(fence.proposed(5, 10, LIVE)).toEqual({ kind: "ignore" });
    fence.reset();
    fence.started(2, LIVE);
    expect(acknowledgeRequest(fence, 4.5, 2)).toEqual({
      action: "command_ack",
      command_generation: 2,
      command_id: 1,
      target_hz: 4.5,
    });
  });
});
