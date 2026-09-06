// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for evidence graphs bound to one exact receipt state
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeliveryReceipt, EvidenceGraphEnvelope } from "@/lib/api";

const apiMock = vi.hoisted(() => ({ evidenceGraphsForDelivery: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import { evidenceKeyFor, useSessionEvidence } from "@/lib/session-evidence";

const RECEIPT: DeliveryReceipt = {
  receipt_id: "delivery.1",
  ir_id: "ir.audio.1",
  ir_digest: `sha256:${"e".repeat(64)}`,
  expected_channel_ids: ["audio.main"],
  event_count: 1,
  events: [],
  reconciliation: { status: "partial", channels: [] },
};

const GRAPH = { graph_id: "graph.1" } as unknown as EvidenceGraphEnvelope;
const LATER_GRAPH = { graph_id: "graph.2" } as unknown as EvidenceGraphEnvelope;

beforeEach(() => {
  apiMock.evidenceGraphsForDelivery.mockReset().mockResolvedValue([GRAPH]);
});
afterEach(cleanup);

describe("evidenceKeyFor", () => {
  it("binds the key to the receipt and how many checkpoints it holds", () => {
    expect(evidenceKeyFor(RECEIPT)).toBe("delivery.1:1");
    expect(evidenceKeyFor({ ...RECEIPT, event_count: 2 })).toBe("delivery.1:2");
  });

  it("has no key before a receipt exists", () => {
    expect(evidenceKeyFor(null)).toBeNull();
  });
});

describe("useSessionEvidence", () => {
  it("asks for nothing and reports ready before a receipt exists", () => {
    const { result } = renderHook(() => useSessionEvidence(null));
    expect(result.current).toEqual({ graphs: [], state: "ready" });
    expect(apiMock.evidenceGraphsForDelivery).not.toHaveBeenCalled();
  });

  it("reports loading until the answer for the current receipt state arrives", async () => {
    const { result } = renderHook(() => useSessionEvidence(RECEIPT));
    expect(result.current.state).toBe("loading");
    expect(result.current.graphs).toEqual([]);
    await waitFor(() => expect(result.current.state).toBe("ready"));
    expect(result.current.graphs).toEqual([GRAPH]);
    expect(apiMock.evidenceGraphsForDelivery).toHaveBeenCalledWith("delivery.1");
  });

  it("reports an unavailable lookup without inventing an empty result", async () => {
    apiMock.evidenceGraphsForDelivery.mockRejectedValue(new Error("evidence offline"));
    const { result } = renderHook(() => useSessionEvidence(RECEIPT));
    await waitFor(() => expect(result.current.state).toBe("unavailable"));
    expect(result.current.graphs).toEqual([]);
  });

  it("stops presenting an older answer the moment the receipt gains a checkpoint", async () => {
    const { result, rerender } = renderHook(
      ({ receipt }: { receipt: DeliveryReceipt }) => useSessionEvidence(receipt),
      { initialProps: { receipt: RECEIPT } },
    );
    await waitFor(() => expect(result.current.graphs).toEqual([GRAPH]));

    apiMock.evidenceGraphsForDelivery.mockResolvedValue([LATER_GRAPH]);
    rerender({ receipt: { ...RECEIPT, event_count: 2 } });
    expect(result.current.state).toBe("loading");
    expect(result.current.graphs).toEqual([]);

    await waitFor(() => expect(result.current.graphs).toEqual([LATER_GRAPH]));
    expect(result.current.state).toBe("ready");
    expect(apiMock.evidenceGraphsForDelivery).toHaveBeenCalledTimes(2);
  });

  it("ignores a lookup that resolves after its receipt state was superseded", async () => {
    let releaseFirst: ((graphs: EvidenceGraphEnvelope[]) => void) | undefined;
    apiMock.evidenceGraphsForDelivery.mockImplementationOnce(
      () =>
        new Promise<EvidenceGraphEnvelope[]>((resolve) => {
          releaseFirst = resolve;
        }),
    );
    const { result, rerender } = renderHook(
      ({ receipt }: { receipt: DeliveryReceipt }) => useSessionEvidence(receipt),
      { initialProps: { receipt: RECEIPT } },
    );
    apiMock.evidenceGraphsForDelivery.mockResolvedValue([LATER_GRAPH]);
    rerender({ receipt: { ...RECEIPT, event_count: 2 } });
    await waitFor(() => expect(result.current.graphs).toEqual([LATER_GRAPH]));

    releaseFirst?.([GRAPH]);
    await waitFor(() => expect(result.current.graphs).toEqual([LATER_GRAPH]));
    expect(result.current.state).toBe("ready");
  });

  it("ignores a lookup that fails after its receipt state was superseded", async () => {
    let rejectFirst: ((cause: Error) => void) | undefined;
    apiMock.evidenceGraphsForDelivery.mockImplementationOnce(
      () =>
        new Promise<EvidenceGraphEnvelope[]>((_resolve, reject) => {
          rejectFirst = reject;
        }),
    );
    const { result, rerender } = renderHook(
      ({ receipt }: { receipt: DeliveryReceipt }) => useSessionEvidence(receipt),
      { initialProps: { receipt: RECEIPT } },
    );
    apiMock.evidenceGraphsForDelivery.mockResolvedValue([LATER_GRAPH]);
    rerender({ receipt: { ...RECEIPT, event_count: 2 } });
    await waitFor(() => expect(result.current.graphs).toEqual([LATER_GRAPH]));

    rejectFirst?.(new Error("evidence offline"));
    await waitFor(() => expect(result.current.state).toBe("ready"));
    expect(result.current.graphs).toEqual([LATER_GRAPH]);
  });

  it("does not repeat the lookup while the receipt state is unchanged", async () => {
    const { result, rerender } = renderHook(
      ({ receipt }: { receipt: DeliveryReceipt }) => useSessionEvidence(receipt),
      { initialProps: { receipt: RECEIPT } },
    );
    await waitFor(() => expect(result.current.state).toBe("ready"));
    rerender({ receipt: { ...RECEIPT } });
    expect(apiMock.evidenceGraphsForDelivery).toHaveBeenCalledTimes(1);
  });
});
