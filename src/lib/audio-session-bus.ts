// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The listening sessions behind the lock screen, the media keys and the persistent bar

import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import {
  bindMediaSession,
  mediaSessionOf,
  showMediaPosition,
  type MediaSessionActions,
  type MediaSessionView,
} from "./media-session";

/** The session the persistent bar and the lock screen show: the most recent claim still held. */
export interface ActiveAudioSession {
  /** Number of this claim, distinct for every claim made since the page loaded. */
  readonly id: number;
  /** Title, play state and length, with the position in whole seconds. */
  readonly view: MediaSessionView;
  /** True when the session can continue after a pause. */
  readonly canPlay: boolean;
  /** True when the session has a timeline to move along. */
  readonly canSeek: boolean;
  /** Page that holds the session's full controls, or `null` when they live only where it plays. */
  readonly href: string | null;
}

/** A player's hold on the shared controls, from the moment it starts until it ends. */
export interface AudioSessionClaim {
  /** Publish the player's latest view and the actions the shared controls call. */
  update(view: MediaSessionView, actions: MediaSessionActions): void;
  /** Withdraw the session; the most recent claim still held takes the controls back. */
  release(): void;
}

/** A request from the persistent bar, carried out by the session's own control. */
export type AudioSessionCommand = "play" | "pause" | "stop";

interface Claim {
  readonly id: number;
  readonly href: string | null;
  view: MediaSessionView;
  actions: MediaSessionActions;
}

interface LockScreenBinding {
  readonly id: number;
  readonly title: string;
  readonly canPlay: boolean;
  readonly canSeek: boolean;
  readonly session: MediaSession;
  readonly withdraw: () => void;
  shown: string;
}

const claims: Claim[] = [];
const listeners = new Set<() => void>();
const sessionEndHandlers = new Set<() => void>();
let lastId = 0;
let active: ActiveAudioSession | null = null;
let binding: LockScreenBinding | null = null;

function holderActions(id: number): MediaSessionActions | undefined {
  const holder = claims.at(-1);
  return holder?.id === id ? holder.actions : undefined;
}

function snapshotOf(claim: Claim): ActiveAudioSession {
  return {
    id: claim.id,
    view: { ...claim.view, positionS: Math.floor(claim.view.positionS) },
    canPlay: claim.actions.play !== undefined,
    canSeek: claim.actions.seekTo !== undefined,
    href: claim.href,
  };
}

// A claim's page never changes, so the same id means the same `href`.
function sameSession(a: ActiveAudioSession | null, b: ActiveAudioSession | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.id === b.id &&
    a.canPlay === b.canPlay &&
    a.canSeek === b.canSeek &&
    a.view.title === b.view.title &&
    a.view.playing === b.view.playing &&
    a.view.positionS === b.view.positionS &&
    a.view.durationS === b.view.durationS
  );
}

function bindHolder(snapshot: ActiveAudioSession): LockScreenBinding | null {
  const session = mediaSessionOf(navigator);
  if (!session) return null;
  const { id, canPlay, canSeek } = snapshot;
  const withdraw = bindMediaSession(session, snapshot.view.title, {
    play: canPlay ? () => holderActions(id)?.play?.() : undefined,
    pause: () => holderActions(id)?.pause(),
    stop: () => holderActions(id)?.stop(),
    seekTo: canSeek ? (seconds) => holderActions(id)?.seekTo?.(seconds) : undefined,
  });
  return { id, title: snapshot.view.title, canPlay, canSeek, session, withdraw, shown: "" };
}

function bindsSameControls(bound: LockScreenBinding, snapshot: ActiveAudioSession | null): boolean {
  return (
    snapshot !== null &&
    bound.id === snapshot.id &&
    bound.title === snapshot.view.title &&
    bound.canPlay === snapshot.canPlay &&
    bound.canSeek === snapshot.canSeek
  );
}

function syncLockScreen(snapshot: ActiveAudioSession | null): void {
  if (binding !== null && !bindsSameControls(binding, snapshot)) {
    binding.withdraw();
    binding = null;
  }
  if (snapshot === null) return;
  binding ??= bindHolder(snapshot);
  if (binding === null) return;
  const { playing, positionS, durationS } = snapshot.view;
  const shown = `${playing}:${positionS}:${durationS}`;
  if (binding.shown === shown) return;
  binding.shown = shown;
  showMediaPosition(binding.session, snapshot.view);
}

function pauseQuietly(claim: Claim): void {
  try {
    claim.actions.pause();
  } catch {
    // A player that cannot pause keeps its own error handling; the others still pause.
  }
}

// The session that starts playing holds the controls; every other playing session pauses.
function takeFocus(claim: Claim): void {
  claims.splice(claims.indexOf(claim), 1);
  claims.push(claim);
  for (const other of [...claims]) if (other !== claim && other.view.playing) pauseQuietly(other);
}

function publish(): void {
  const holder = claims.at(-1);
  const next = holder ? snapshotOf(holder) : null;
  syncLockScreen(next);
  if (sameSession(active, next)) return;
  active = next;
  for (const listener of [...listeners]) listener();
}

/**
 * Hold the shared controls for a starting session until the returned claim is released.
 *
 * One session plays at a time: a claim that plays, or later starts playing again, pauses every
 * other playing session through its own control (a live voice without pause ends) and holds the
 * lock screen, the media keys and the persistent bar. When it is released, the one before it
 * takes them back. A handler left on the lock screen by a session that no longer holds the
 * controls does nothing. `href` names the page a session that outlives its page returns to.
 */
export function claimAudioSession(
  view: MediaSessionView,
  actions: MediaSessionActions,
  href: string | null = null,
): AudioSessionClaim {
  lastId += 1;
  const claim: Claim = { id: lastId, href, view, actions };
  claims.push(claim);
  if (view.playing) takeFocus(claim);
  publish();
  let held = true;
  return {
    update(nextView, nextActions) {
      if (!held) return;
      const resumed = nextView.playing && !claim.view.playing;
      claim.view = nextView;
      claim.actions = nextActions;
      if (resumed) takeFocus(claim);
      publish();
    },
    release() {
      if (!held) return;
      held = false;
      claims.splice(claims.indexOf(claim), 1);
      publish();
    },
  };
}

/** The session the shared controls currently act on, or `null` when nothing plays. */
export function activeAudioSession(): ActiveAudioSession | null {
  return active;
}

/** Hear every change of the active session; returns the function that stops listening. */
export function subscribeAudioSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Carry out `command` through the session `id`'s own control.
 *
 * Nothing happens once another session holds the controls, so a press on a bar that has
 * not yet shown the change never reaches the newer session.
 */
export function commandAudioSession(id: number, command: AudioSessionCommand): void {
  const actions = holderActions(id);
  if (command === "play") actions?.play?.();
  else if (command === "pause") actions?.pause();
  else actions?.stop();
}

/**
 * Register a module-store cleanup callback invoked after `endEveryAudioSession()` stops claims.
 *
 * Module-owned stores whose streams or pending activations may hold no active bar claim yet
 * register here so sign-out or account change clears their slots and state without pulling
 * page-specific stores into the root layout bundle.
 *
 * @param handler Cleanup callback invoked on `endEveryAudioSession()`.
 * @returns Unsubscribe callback.
 */
export function onAudioSessionsEnded(handler: () => void): () => void {
  sessionEndHandlers.add(handler);
  return () => {
    sessionEndHandlers.delete(handler);
  };
}

/**
 * Stop every session through its own control, newest first, as when the account changes.
 *
 * A control or store cleanup that throws does not keep the remaining sessions or stores live.
 */
export function endEveryAudioSession(): void {
  for (const claim of [...claims].reverse()) {
    try {
      claim.actions.stop();
    } catch {
      // The remaining sessions still stop; the failing player keeps its own error handling.
    }
  }
  for (const handler of [...sessionEndHandlers]) {
    try {
      handler();
    } catch {
      // Remaining module-store cleanups still run.
    }
  }
}

/**
 * Pause every playing session through its own control, as a measurement that needs silence does.
 *
 * Returns true when a session was playing. A live voice without pause ends.
 */
export function pauseEveryAudioSession(): boolean {
  const playing = claims.filter((claim) => claim.view.playing);
  for (const claim of playing) pauseQuietly(claim);
  return playing.length > 0;
}

const noActiveSession = (): ActiveAudioSession | null => null;

/** The active session for a component, re-rendered at most once per elapsed second. */
export function useActiveAudioSession(): ActiveAudioSession | null {
  return useSyncExternalStore(subscribeAudioSession, activeAudioSession, noActiveSession);
}

function delegate(latest: RefObject<MediaSessionActions>, canPlay: boolean, canSeek: boolean): MediaSessionActions {
  return {
    play: canPlay ? () => latest.current.play?.() : undefined,
    pause: () => latest.current.pause(),
    stop: () => latest.current.stop(),
    seekTo: canSeek ? (seconds) => latest.current.seekTo?.(seconds) : undefined,
  };
}

/**
 * Hold the shared controls while a component's session plays; `null` releases them.
 *
 * The actions are read from the latest render, and the view is published once per elapsed
 * second, so the lock screen is bound once per title and set of offered actions.
 */
export function useAudioSession(view: MediaSessionView | null, actions: MediaSessionActions): void {
  const latest = useRef(actions);
  const claim = useRef<AudioSessionClaim | null>(null);
  useEffect(() => {
    latest.current = actions;
  });
  const live = view !== null;
  const title = view?.title ?? "";
  const playing = view?.playing ?? false;
  const second = view ? Math.floor(view.positionS) : 0;
  const durationS = view?.durationS ?? 0;
  const canPlay = actions.play !== undefined;
  const canSeek = actions.seekTo !== undefined;
  useEffect(() => {
    if (!live) return;
    return () => {
      claim.current?.release();
      claim.current = null;
    };
  }, [live]);
  useEffect(() => {
    if (!live) return;
    const next = { title, playing, positionS: second, durationS };
    const offered = delegate(latest, canPlay, canSeek);
    if (claim.current) claim.current.update(next, offered);
    else claim.current = claimAudioSession(next, offered);
  }, [live, title, playing, second, durationS, canPlay, canSeek]);
}
