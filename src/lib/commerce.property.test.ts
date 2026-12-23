// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Completed downloads still require the original asset passport
import { createHash } from "node:crypto";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { downloadVerifiedAsset, type DeliveryTicketIssued } from "./commerce";

/** Build a delivery receipt with an independently calculated digest. */
function completed(bytes: Uint8Array): DeliveryTicketIssued {
  const timestamp = "2026-12-23T00:00:00Z";
  return {
    ticket: {
      delivery_id: "delivery", entitlement_id: "entitlement", state: "completed",
      request_count: 1, served_ranges: [{ start: 0, end: bytes.length - 1 }],
      created_at: timestamp, updated_at: timestamp, completed_at: timestamp, expires_at: timestamp,
      asset: {
        asset_id: "asset", programme_id: "session", programme_version: "1", role: "source_master",
        media_type: "audio/wav", codec: null, locale: null, byte_length: bytes.length,
        artifact_sha256: createHash("sha256").update(bytes).digest("hex"),
      },
    },
    token: "", download_path: "",
  };
}

it("accepts the exact completed prefix and rejects changed bytes or a mismatched offset", async () => {
  await fc.assert(fc.asyncProperty(
    fc.uint8Array({ minLength: 1, maxLength: 2048 }), fc.nat(), fc.integer({ min: 0, max: 7 }),
    async (bytes, index, bit) => {
      const issued = completed(bytes);
      const checkpoint = { bytes, next_offset: bytes.length };
      const verified = await downloadVerifiedAsset(issued, checkpoint);
      expect(verified.bytes).toEqual(bytes);
      const changed = bytes.slice();
      const offset = index % bytes.length;
      changed[offset] ^= 1 << bit;
      await expect(downloadVerifiedAsset(issued, { ...checkpoint, bytes: changed })).rejects.toThrow(/passport/);
      await expect(downloadVerifiedAsset(issued, { bytes, next_offset: offset })).rejects.toThrow(/byte prefix/);
    },
  ), { numRuns: 32 });
});
