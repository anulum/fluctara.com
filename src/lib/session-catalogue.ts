// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Protocol catalogue and the custody of one in-flight stream request.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, streamSrc, type Protocol } from "./api";
import type { Quality } from "./generators";
import { DEFAULT_LENGTH, sessionMinutes, type SessionLength } from "./session-projection";

/** Inputs the catalogue needs to request a signed stream. */
export interface SessionCatalogueInputs {
  /** Whether an authenticated account is present; nothing loads without one. */
  signedIn: boolean;
  /** Render quality requested from the engine. */
  quality: Quality;
  /** Last detected audio route verdict; `false` refuses playback outright. */
  playbackAllowed: boolean | undefined;
}

/** The protocol catalogue, the current selection and its playback request. */
export interface SessionCatalogue {
  protocols: Protocol[];
  loadingProtocols: boolean;
  error: string | null;
  selected: Protocol | null;
  lengthMin: SessionLength;
  setLengthMin: (length: SessionLength) => void;
  generating: boolean;
  src: string | null;
  elapsed: number;
  setElapsed: (seconds: number) => void;
  retryProtocols: () => void;
  selectAndPlay: (protocol: Protocol) => void;
  loadSession: (protocol: Protocol, minutes: number) => Promise<void>;
  cancelGeneration: () => void;
}

/**
 * Own the protocol catalogue and the single stream request that may be in flight.
 *
 * Exactly one request is current at a time. Starting another aborts the previous
 * one and advances a generation counter, so a response that arrives after it was
 * superseded is discarded rather than swapped into the player. The previous
 * stream stays mounted until a new URL arrives, so changing protocol never
 * flashes an empty player.
 *
 * @param inputs Sign-in state, render quality and the output-route verdict.
 * @returns The catalogue, the current selection and the playback request controls.
 */
export function useSessionCatalogue({
  signedIn,
  quality,
  playbackAllowed,
}: SessionCatalogueInputs): SessionCatalogue {
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [loadingProtocols, setLoadingProtocols] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Protocol | null>(null);
  const [lengthMin, setLengthMin] = useState<SessionLength>(DEFAULT_LENGTH);
  const [generating, setGenerating] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const requestIdRef = useRef(0);
  const requestAbortRef = useRef<AbortController | null>(null);

  useEffect(() => () => requestAbortRef.current?.abort(), []);

  const loadProtocols = useCallback(() => {
    api
      .protocols()
      .then((r) =>
        setProtocols([...r.protocols].sort((a, b) => b.popularity_score - a.popularity_score)),
      )
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setLoadingProtocols(false));
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    loadProtocols();
  }, [signedIn, loadProtocols]);

  const loadSession = async (protocol: Protocol, minutes: number) => {
    if (playbackAllowed === false) {
      setError("Playback is blocked because the last detected audio route disconnected.");
      return;
    }
    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;
    const requestId = ++requestIdRef.current;
    setError(null);
    setElapsed(0);
    setGenerating(true);
    try {
      const { url } = await api.getStreamToken(
        protocol.id,
        minutes * 60,
        { sample_rate: quality.sample_rate, bit_depth: quality.bit_depth },
        controller.signal,
      );
      if (requestId !== requestIdRef.current) return;
      setSrc(streamSrc(url));
    } catch (cause) {
      if (requestId === requestIdRef.current) {
        setError(cause instanceof Error ? cause.message : "Playback failed");
      }
    } finally {
      if (requestId === requestIdRef.current) {
        requestAbortRef.current = null;
        setGenerating(false);
      }
    }
  };

  const cancelGeneration = () => {
    requestIdRef.current += 1;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setGenerating(false);
    setSrc(null);
    setElapsed(0);
  };

  const retryProtocols = () => {
    setLoadingProtocols(true);
    setError(null);
    loadProtocols();
  };

  const selectAndPlay = (protocol: Protocol) => {
    setSelected(protocol);
    void loadSession(protocol, sessionMinutes(protocol, lengthMin));
  };

  return {
    protocols,
    loadingProtocols,
    error,
    selected,
    lengthMin,
    setLengthMin,
    generating,
    src,
    elapsed,
    setElapsed,
    retryProtocols,
    selectAndPlay,
    loadSession,
    cancelGeneration,
  };
}
