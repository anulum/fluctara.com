// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: prepared protocol audio streams

/**
 * Types and the client method for `/api/v1/stream/tokens`: preparing an owner-bound render of
 * a protocol template. A prepared token is not playable by itself: the audio route serves a
 * stream only after the listening admission (`/api/v1/stream/activate`, called by the
 * listening client) has exchanged it for an admitted token.
 *
 * @module
 */
import { request } from "./transport";

/** Render quality the backend honours (sample rate in Hz, bit depth in bits). */
export interface AudioQuality {
  /** Sample rate in hertz, 8,000–192,000; 44,100 when omitted. */
  sample_rate: number;
  /** Bit depth: 16, 24 or 32; 16 when omitted. */
  bit_depth: number;
}

/** A prepared, owner-bound stream token and the audio route it will play from once admitted. */
export interface StreamToken {
  /** The signed token. */
  token: string;
  /** Audio route carrying the token; it answers 403 until the stream is admitted. */
  url: string;
  /** Lifetime of the token in seconds. */
  expires_in: number;
  /** Media type of the stream, `audio/wav`. */
  content_type: string;
}

/** Client methods for the stream token route, merged into the shared `api` object. */
export const streamApi = {
  /**
   * Prepare an owner-bound render of a full multi-phase protocol session. Once admitted, the
   * audio GET synthesises every phase at its own carrier/beat across `duration_s`; a shorter
   * duration is a time-compressed session, not a different protocol. The optional signal
   * cancels token preparation before the URL reaches the player.
   */
  getStreamToken: (
    protocolId: string,
    duration_s: number,
    quality?: AudioQuality,
    signal?: AbortSignal,
  ) =>
    request<StreamToken>(
      "/api/v1/stream/tokens",
      {
        method: "POST",
        signal,
        body: JSON.stringify({
          protocol_id: protocolId,
          duration_s,
          ...(quality ?? {}),
        }),
      },
      true,
    ),
};
