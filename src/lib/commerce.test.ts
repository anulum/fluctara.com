// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — One-time purchase delivery client tests

import { beforeEach, describe, expect, it, vi } from "vitest";
import { authenticatedFetch, authenticatedJson } from "./api";
import {
  DownloadInterruptedError,
  downloadVerifiedAsset,
  issueDeliveryTicket,
  listEntitledAssets,
  listOrders,
  purchaseExport,
  sha256Hex,
  type AssetPassport,
  type DeliveryTicketIssued,
} from "./commerce";

vi.mock("./api", () => ({
  authenticatedFetch: vi.fn(),
  authenticatedJson: vi.fn(),
}));

const jsonMock = vi.mocked(authenticatedJson);
const fetchMock = vi.mocked(authenticatedFetch);
const bytes = new TextEncoder().encode("verified paid protocol bytes");

async function passport(): Promise<AssetPassport> {
  return {
    asset_id: "asset-one",
    programme_id: "programme-one",
    programme_version: "1.0.0",
    role: "source_master",
    artifact_sha256: await sha256Hex(bytes),
    media_type: "audio/flac",
    byte_length: bytes.byteLength,
    codec: null,
    locale: null,
  };
}

async function issued(): Promise<DeliveryTicketIssued> {
  return {
    ticket: {
      delivery_id: "delivery-one",
      entitlement_id: "entitlement-one",
      asset: await passport(),
      state: "active",
      request_count: 0,
      served_ranges: [],
      expires_at: "2026-08-09T02:15:00Z",
      created_at: "2026-08-09T02:00:00Z",
      updated_at: "2026-08-09T02:00:00Z",
      completed_at: null,
    },
    token: "delivery-token-material-long-enough",
    download_path: "/api/v1/order-delivery/delivery-one",
  };
}

function rangeResponse(content: Uint8Array, start: number, total: number): Response {
  return new Response(Uint8Array.from(content).buffer, {
    status: 206,
    headers: { "Content-Range": `bytes ${start}-${start + content.byteLength - 1}/${total}` },
  });
}

beforeEach(() => vi.clearAllMocks());

describe("commerce delivery API", () => {
  it("uses only authenticated owner-scoped endpoints", async () => {
    jsonMock.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce(await issued());
    await listOrders();
    await listEntitledAssets("entitlement one");
    await issueDeliveryTicket("entitlement-one", "asset-one", "ticket-key");
    expect(jsonMock.mock.calls[0][0]).toBe("/api/v1/orders");
    expect(jsonMock.mock.calls[1][0]).toContain("entitlement%20one/assets");
    expect(jsonMock.mock.calls[2]).toEqual([
      "/api/v1/order-delivery/tickets",
      {
        method: "POST",
        body: JSON.stringify({
          idempotency_key: "ticket-key",
          entitlement_id: "entitlement-one",
          asset_id: "asset-one",
        }),
      },
    ]);
  });

  it("downloads ordered ranges and verifies the immutable digest", async () => {
    const ticket = await issued();
    fetchMock
      .mockResolvedValueOnce(rangeResponse(bytes.slice(0, 8), 0, bytes.byteLength))
      .mockResolvedValueOnce(rangeResponse(bytes.slice(8, 16), 8, bytes.byteLength))
      .mockResolvedValueOnce(rangeResponse(bytes.slice(16, 24), 16, bytes.byteLength))
      .mockResolvedValueOnce(rangeResponse(bytes.slice(24), 24, bytes.byteLength));
    const progress = vi.fn();
    const result = await downloadVerifiedAsset(ticket, undefined, progress, 8);
    expect(Array.from(result.bytes)).toEqual(Array.from(bytes));
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({
      "X-Fluctara-Delivery-Token": ticket.token,
      Range: "bytes=0-7",
    });
    expect(progress).toHaveBeenLastCalledWith(bytes.byteLength, bytes.byteLength);
  });

  it("returns an exact prefix checkpoint and resumes with a fresh ticket", async () => {
    const first = await issued();
    fetchMock
      .mockResolvedValueOnce(rangeResponse(bytes.slice(0, 10), 0, bytes.byteLength))
      .mockRejectedValueOnce(new TypeError("offline"));
    let interrupted: DownloadInterruptedError | null = null;
    try {
      await downloadVerifiedAsset(first, undefined, undefined, 10);
    } catch (error) {
      interrupted = error as DownloadInterruptedError;
    }
    expect(interrupted).toBeInstanceOf(DownloadInterruptedError);
    expect(interrupted?.checkpoint.next_offset).toBe(10);
    const replacement = { ...(await issued()), token: "replacement-delivery-token-material" };
    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(rangeResponse(bytes.slice(10, 20), 10, bytes.byteLength))
      .mockResolvedValueOnce(rangeResponse(bytes.slice(20), 20, bytes.byteLength));
    const result = await downloadVerifiedAsset(
      replacement,
      interrupted?.checkpoint,
      undefined,
      10,
    );
    expect(Array.from(result.bytes)).toEqual(Array.from(bytes));
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Range: "bytes=10-19" });
  });

  it("rejects complete bytes whose SHA-256 differs from the passport", async () => {
    const ticket = await issued();
    ticket.ticket.asset.artifact_sha256 = "0".repeat(64);
    fetchMock.mockResolvedValueOnce(rangeResponse(bytes, 0, bytes.byteLength));
    await expect(downloadVerifiedAsset(ticket, undefined, undefined, bytes.byteLength)).rejects.toThrow(
      "immutable SHA-256",
    );
  });

  it("rejects invalid checkpoints and chunk sizes before network access", async () => {
    const ticket = await issued();
    await expect(
      downloadVerifiedAsset(
        ticket,
        { bytes: new Uint8Array([1]), next_offset: 2 },
        undefined,
        8,
      ),
    ).rejects.toThrow("checkpoint");
    await expect(downloadVerifiedAsset(ticket, undefined, undefined, 0)).rejects.toThrow(
      "positive",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [new Response(JSON.stringify({ detail: "ticket expired" }), { status: 410 }), "ticket expired"],
    [new Response("not-json", { status: 503 }), "The download was interrupted. The server cannot answer at the moment."],
    [new Response(JSON.stringify({ detail: 7 }), { status: 409 }), "The download was interrupted. The server did not accept this."],
  ])("preserves bounded delivery errors", async (response, expected) => {
    fetchMock.mockResolvedValueOnce(response);
    await expect(
      downloadVerifiedAsset(await issued(), undefined, undefined, bytes.byteLength),
    ).rejects.toThrow(expected);
  });

  it("rejects non-range, malformed-range, and truncated responses", async () => {
    const ticket = await issued();
    fetchMock.mockResolvedValueOnce(new Response(bytes, { status: 200 }));
    await expect(
      downloadVerifiedAsset(ticket, undefined, undefined, bytes.byteLength),
    ).rejects.toThrow("did not honour");

    fetchMock.mockResolvedValueOnce(
      new Response(bytes, { status: 206, headers: { "Content-Range": "bytes 1-27/28" } }),
    );
    await expect(
      downloadVerifiedAsset(ticket, undefined, undefined, bytes.byteLength),
    ).rejects.toThrow("unexpected byte range");

    fetchMock.mockResolvedValueOnce(
      new Response(bytes.slice(0, -1), {
        status: 206,
        headers: { "Content-Range": `bytes 0-${bytes.byteLength - 1}/${bytes.byteLength}` },
      }),
    );
    await expect(
      downloadVerifiedAsset(ticket, undefined, undefined, bytes.byteLength),
    ).rejects.toThrow("length is incomplete");
  });

  it("normalises non-Error interruptions and accepts an already complete checkpoint", async () => {
    const ticket = await issued();
    fetchMock.mockRejectedValueOnce("offline");
    await expect(
      downloadVerifiedAsset(ticket, undefined, undefined, bytes.byteLength),
    ).rejects.toThrow("Download interrupted");

    fetchMock.mockReset();
    const complete = await downloadVerifiedAsset(ticket, {
      bytes,
      next_offset: bytes.byteLength,
    });
    expect(Array.from(complete.bytes)).toEqual(Array.from(bytes));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("verifies the canonical purchase export digest", async () => {
    const exported = {
      schema_name: "fluctara.purchase-export.v1" as const,
      subject_user_id: "alice",
      exported_at: "2026-08-09T02:00:00Z",
      orders: [],
      assets: [],
    };
    const canonical = JSON.stringify(exported, Object.keys(exported).sort());
    jsonMock.mockResolvedValueOnce({
      export: exported,
      export_sha256: await sha256Hex(new TextEncoder().encode(canonical)),
    });
    await expect(purchaseExport()).resolves.toMatchObject({ export: exported });
    jsonMock.mockResolvedValueOnce({ export: exported, export_sha256: "0".repeat(64) });
    await expect(purchaseExport()).rejects.toThrow("digest verification");
  });

  it("canonicalises nested arrays and objects in purchase exports", async () => {
    const exported = {
      schema_name: "fluctara.purchase-export.v1" as const,
      subject_user_id: "alice",
      exported_at: "2026-08-09T02:00:00Z",
      orders: [
        {
          order: {
            order_id: "order-one",
            sku_id: "sku-one",
            programme_id: "programme-one",
            programme_version: "1.0.0",
            currency: "CHF",
            unit_amount_minor: 4900,
            state: "fulfilled",
            updated_at: "2026-08-09T02:00:00Z",
          },
          entitlements: [],
          payment_attempts: [null, "provider-independent"],
          grants: [],
          events: [],
        },
      ],
      assets: [],
    };
    const stable = (value: unknown): string => {
      if (value === null || typeof value !== "object") return JSON.stringify(value);
      if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
      const record = value as Record<string, unknown>;
      return `{${Object.keys(record)
        .sort()
        .map((key) => `${JSON.stringify(key)}:${stable(record[key])}`)
        .join(",")}}`;
    };
    jsonMock.mockResolvedValueOnce({
      export: exported,
      export_sha256: await sha256Hex(new TextEncoder().encode(stable(exported))),
    });
    await expect(purchaseExport()).resolves.toMatchObject({ export: exported });
  });
});
