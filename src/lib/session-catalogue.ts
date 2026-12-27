// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Module-owned protocol catalogue and persistent independent /session playback.
"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { failureText } from "./failure-text";
import { onAudioSessionsEnded } from "./audio-session-bus";
import { api, streamSrc, type Protocol } from "./api";
import type { Quality } from "./generators";
import type { ListeningClient } from "./listening-client";
import { DEFAULT_LENGTH, sessionMinutes, type SessionLength } from "./session-projection";
import {
  bindSharedAudioSlot,
  clearSharedAudioSlot,
  SESSION_PAGE_HREF,
  sessionListeningClient,
  setSharedAudioPlaybackAllowed,
} from "./shared-audio-player";

/** Inputs the catalogue needs to load protocols and request a signed stream. */
export interface SessionCatalogueInputs {
  /** Signed-in account that owns the selection and stream; `null` before hydration. */
  accountId: string | null;
  /** Account-scoped listening admission client; defaults to `sessionListeningClient(accountId)`. */
  listening?: ListeningClient;
  /** Whether an authenticated account is present; nothing loads without one. */
  signedIn: boolean;
  /** Render quality requested from the engine. */
  quality: Quality;
  /** Last detected audio route verdict; `false` refuses playback outright. */
  playbackAllowed: boolean | undefined;
}

/** Snapshot of the protocol catalogue, the selected protocol and its persistent playback state. */
export interface SessionCatalogueState {
  /** Account that owns this catalogue state, or `null` before adoption. */
  readonly accountId: string | null;
  /** Loaded protocols sorted by descending popularity. */
  readonly protocols: Protocol[];
  /** True while the protocol catalogue request is in flight. */
  readonly loadingProtocols: boolean;
  /** Latest catalogue or stream-token error message, or `null` when none occurred. */
  readonly error: string | null;
  /** Selected protocol for independent no-device playback, or `null` before selection. */
  readonly selected: Protocol | null;
  /** Selected duration compression preset. */
  readonly lengthMin: SessionLength;
  /** True while a stream token is being prepared. */
  readonly generating: boolean;
  /** Signed stream URL bound to `"session-protocol"`, or `null` when none is loaded. */
  readonly src: string | null;
  /** Elapsed playback seconds reported by the `"session-protocol"` player. */
  readonly elapsed: number;
}

/** The protocol catalogue, the current selection and its playback request controls. */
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

function initialStateFor(accountId: string | null): SessionCatalogueState {
  return {
    accountId,
    protocols: [],
    loadingProtocols: true,
    error: null,
    selected: null,
    lengthMin: DEFAULT_LENGTH,
    generating: false,
    src: null,
    elapsed: 0,
  };
}

const UNADOPTED: SessionCatalogueState = initialStateFor(null);

let state: SessionCatalogueState = UNADOPTED;
const listeners = new Set<() => void>();
let catalogueEpoch = 0;
let loadedForAccount: string | null = null;
let requestId = 0;
let requestAbort: AbortController | null = null;

function set(patch: Partial<SessionCatalogueState>): void {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) listener();
}

function abortInFlightStreamRequest(): void {
  if (!requestAbort) return;
  requestId += 1;
  requestAbort.abort();
  requestAbort = null;
  set({ generating: false });
}

function loadCatalogueProtocols(epoch: number): void {
  api
    .protocols()
    .then((response) => {
      if (epoch !== catalogueEpoch) return;
      set({
        protocols: [...response.protocols].sort(
          (a, b) => b.popularity_score - a.popularity_score,
        ),
        loadingProtocols: false,
      });
    })
    .catch((cause: unknown) => {
      if (epoch !== catalogueEpoch) return;
      set({ error: failureText(cause, "The protocols could not be loaded. Reload the page."), loadingProtocols: false });
    });
}

/** Return the current module-store snapshot; the same object until state changes. */
export function sessionCatalogueState(): SessionCatalogueState {
  return state;
}

/** Subscribe to changes of the module-owned session catalogue state. */
export function subscribeSessionCatalogue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Adopt the session-catalogue store for `accountId`, clearing any independent protocol
 * session left behind by another account and loading protocols once for `accountId`.
 *
 * @param accountId Signed-in account identifier.
 */
export function adoptSessionCatalogue(accountId: string): void {
  if (state.accountId !== accountId) {
    catalogueEpoch += 1;
    loadedForAccount = null;
    abortInFlightStreamRequest();
    clearSharedAudioSlot("session-protocol");
    set(initialStateFor(accountId));
  }
  if (loadedForAccount !== accountId) {
    loadedForAccount = accountId;
    loadCatalogueProtocols(catalogueEpoch);
  }
}

/**
 * Reset the session-catalogue store and clear `"session-protocol"`, returning to an unadopted
 * empty state.
 */
export function resetSessionCatalogue(): void {
  catalogueEpoch += 1;
  loadedForAccount = null;
  abortInFlightStreamRequest();
  clearSharedAudioSlot("session-protocol");
  set(UNADOPTED);
}

onAudioSessionsEnded(resetSessionCatalogue);

/**
 * Update elapsed seconds on the active independent protocol session.
 *
 * @param seconds Elapsed playback position in seconds.
 */
export function setSessionCatalogueElapsed(seconds: number): void {
  set({ elapsed: seconds });
}

/**
 * Set the chosen session length preset for the next protocol request.
 *
 * @param lengthMin Duration preset (`2`, `5`, `15`, `30`, or `"full"`).
 */
export function setSessionCatalogueLength(lengthMin: SessionLength): void {
  set({ lengthMin });
}

/**
 * Retry loading the protocol catalogue for the adopted account.
 */
export function retrySessionCatalogueProtocols(): void {
  if (state.accountId === null) return;
  catalogueEpoch += 1;
  loadedForAccount = state.accountId;
  set({ loadingProtocols: true, error: null });
  loadCatalogueProtocols(catalogueEpoch);
}

/**
 * Cancel an in-flight stream preparation and drop any loaded independent protocol stream.
 */
export function cancelSessionCatalogueGeneration(): void {
  requestId += 1;
  requestAbort?.abort();
  requestAbort = null;
  clearSharedAudioSlot("session-protocol");
  set({ generating: false, src: null, elapsed: 0 });
}

/**
 * Request a signed stream for `protocol` at `minutes` and bind it directly to `"session-protocol"`.
 *
 * @param protocol Selected protocol definition.
 * @param minutes Target duration in minutes.
 * @param inputs Current render quality, output permission and listening client.
 */
export async function loadSessionCatalogueStream(
  protocol: Protocol,
  minutes: number,
  inputs: SessionCatalogueInputs,
): Promise<void> {
  if (inputs.playbackAllowed === false) {
    set({ error: "Playback is blocked because the last detected audio route disconnected." });
    return;
  }
  const ownerId = inputs.signedIn ? inputs.accountId : null;
  if (ownerId === null) return;

  requestAbort?.abort();
  const controller = new AbortController();
  requestAbort = controller;
  const currentRequest = ++requestId;
  const epoch = catalogueEpoch;
  set({ error: null, elapsed: 0, generating: true });
  try {
    const { url } = await api.getStreamToken(
      protocol.id,
      minutes * 60,
      { sample_rate: inputs.quality.sample_rate, bit_depth: inputs.quality.bit_depth },
      controller.signal,
    );
    if (currentRequest !== requestId || epoch !== catalogueEpoch) return;
    const nextSrc = streamSrc(url);
    const client = inputs.listening ?? sessionListeningClient(ownerId);
    bindSharedAudioSlot("session-protocol", {
      accountId: ownerId,
      src: nextSrc,
      mediaTitle: protocol.name,
      href: SESSION_PAGE_HREF,
      autoPlay: true,
      playbackAllowed: true,
      prepareSource: (intent) => client.stream(intent, nextSrc),
      onTimeUpdate: setSessionCatalogueElapsed,
      onEnded: () => {
        const current = sessionCatalogueState();
        const total = current.selected
          ? sessionMinutes(current.selected, current.lengthMin) * 60
          : minutes * 60;
        setSessionCatalogueElapsed(total);
      },
    });
    set({ src: nextSrc });
  } catch (cause) {
    if (currentRequest === requestId && epoch === catalogueEpoch) {
      set({ error: failureText(cause, "Playback failed") });
    }
  } finally {
    if (currentRequest === requestId && epoch === catalogueEpoch) {
      requestAbort = null;
      set({ generating: false });
    }
  }
}

const unadopted = (): SessionCatalogueState => UNADOPTED;

/**
 * View the module-owned protocol catalogue and persistent independent `/session` playback.
 *
 * If the screen unmounts while a stream token is still in flight (`generating`), that
 * unstarted request is aborted so audio never starts unexpectedly on another page; an
 * already-playing `"session-protocol"` stream continues uninterrupted across pages.
 *
 * @param inputs Sign-in state, account identity, render quality and output-route verdict.
 * @returns The catalogue, the current selection and the playback request controls.
 */
export function useSessionCatalogue(inputs: SessionCatalogueInputs): SessionCatalogue {
  const resolvedAccountId = inputs.signedIn ? inputs.accountId : null;
  const latestInputs = useRef(inputs);
  useEffect(() => {
    latestInputs.current = inputs;
  });

  useEffect(() => {
    if (resolvedAccountId !== null) adoptSessionCatalogue(resolvedAccountId);
  }, [resolvedAccountId]);

  useEffect(() => {
    if (resolvedAccountId !== null && state.accountId === resolvedAccountId) {
      setSharedAudioPlaybackAllowed("session-protocol", inputs.playbackAllowed !== false);
    }
  }, [resolvedAccountId, inputs.playbackAllowed]);

  useEffect(() => () => abortInFlightStreamRequest(), []);

  const current = useSyncExternalStore(
    subscribeSessionCatalogue,
    () =>
      resolvedAccountId !== null && state.accountId === resolvedAccountId ? state : UNADOPTED,
    unadopted,
  );

  return {
    protocols: current.protocols,
    loadingProtocols: current.loadingProtocols,
    error: current.error,
    selected: current.selected,
    lengthMin: current.lengthMin,
    setLengthMin: setSessionCatalogueLength,
    generating: current.generating,
    src: current.src,
    elapsed: current.elapsed,
    setElapsed: setSessionCatalogueElapsed,
    retryProtocols: retrySessionCatalogueProtocols,
    selectAndPlay: (protocol: Protocol) => {
      set({ selected: protocol });
      void loadSessionCatalogueStream(
        protocol,
        sessionMinutes(protocol, state.lengthMin),
        latestInputs.current,
      );
    },
    loadSession: (protocol: Protocol, minutes: number) =>
      loadSessionCatalogueStream(protocol, minutes, latestInputs.current),
    cancelGeneration: cancelSessionCatalogueGeneration,
  };
}
