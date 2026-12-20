// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The /plans listening session, which keeps playing while the listener moves between pages

import { useEffect, useSyncExternalStore } from "react";
import type { DiscreteMultichannelHost } from "./audio-graph";
import { claimAudioSession, type AudioSessionClaim } from "./audio-session-bus";
import type { AmbientPlanConfigV1 } from "./ambient/bed-adapter";
import type { AmbientStatus } from "./ambient/controller";
import type { BedAdmission } from "./ambient/headroom";
import type { ListeningClient, ListeningLease } from "./listening-client";
import type { MediaSessionActions } from "./media-session";
import { onWithdrawal } from "./privacy-choice";
import { createSessionPlayer, type SessionPlayer } from "./session-player";
import { PLAN_CATALOGUE, type SessionPlan } from "./session-plans";
import { totalPlanDurationMs, type PlanPosition } from "./session-timeline";

/** Page whose controls a plan session returns to from the persistent bar. */
export const PLAN_SESSION_HREF = "/plans";

/** The listener's choices on `/plans` and the state of the session they started. */
export interface PlanSessionState {
  /** Account these choices belong to; `null` before a signed-in page has adopted them. */
  readonly accountId: string | null;
  /** Built-in plan selected in the picker. */
  readonly planId: string;
  /** True when the plan's alpha scenes are to be tuned to the passport's alpha frequency. */
  readonly tuneAlpha: boolean;
  /** Invalidates passport reads and tuned start requests after either consent changes. */
  readonly calibrationRevision: number;
  /** Output volume from 0 to 1. */
  readonly volume: number;
  /** Channel balance from left to right, identity preserving. */
  readonly balance: number;
  /** Optional background chosen for the session, or `null` for none. */
  readonly ambient: AmbientPlanConfigV1 | null;
  /** True from the start request until the session stops or ends. */
  readonly running: boolean;
  /** True while a running session is paused. */
  readonly paused: boolean;
  /** True while a seek is in flight. */
  readonly seeking: boolean;
  /** Latest timeline position reported by the player. */
  readonly position: PlanPosition | null;
  /** True when the output device has a single channel. */
  readonly monoDestination: boolean;
  /** Active discrete multichannel destination host owned by the running plan player, or `null`. */
  readonly multichannelHost: DiscreteMultichannelHost | null;
  /** Latest optional-background status reported by the player. */
  readonly ambientStatus: AmbientStatus | null;
  /** Latest optional-background headroom verdict reported by the player. */
  readonly ambientAdmission: BedAdmission | null;
  /** Message of the latest failed request, cleared by the next request. */
  readonly error: string | null;
}

function choicesFor(accountId: string | null): PlanSessionState {
  return {
    accountId,
    planId: PLAN_CATALOGUE[0].id,
    tuneAlpha: false,
    calibrationRevision: 0,
    volume: 0.8,
    balance: 0,
    ambient: null,
    running: false,
    paused: false,
    seeking: false,
    position: null,
    monoDestination: false,
    multichannelHost: null,
    ambientStatus: null,
    ambientAdmission: null,
    error: null,
  };
}

const STOPPED = {
  running: false,
  paused: false,
  seeking: false,
  monoDestination: false,
  multichannelHost: null,
  ambientStatus: null,
  ambientAdmission: null,
  position: null,
} as const satisfies Partial<PlanSessionState>;

/** Choices shown to an account the store has not adopted yet. */
const UNADOPTED: PlanSessionState = choicesFor(null);

let state: PlanSessionState = UNADOPTED;
const listeners = new Set<() => void>();
let player: SessionPlayer | null = null;
let lease: ListeningLease | null = null;
let claim: AudioSessionClaim | null = null;
let playing: { title: string; durationS: number; tuned: boolean } | null = null;
let generation = 0;
let starting = false;
let intent: string | null = null;

const controls: MediaSessionActions = {
  play: () => {
    if (state.paused) void togglePlanPause();
  },
  pause: () => {
    if (!state.paused) void togglePlanPause();
  },
  stop: () => stopPlanSession(),
  seekTo: (seconds) => void seekPlanSession(Math.round(seconds * 1000)),
};

function syncClaim(): void {
  if (!state.running || playing === null) {
    claim?.release();
    claim = null;
    return;
  }
  const view = {
    title: playing.title,
    playing: !state.paused,
    positionS: (state.position?.totalElapsedMs ?? 0) / 1000,
    durationS: playing.durationS,
  };
  if (claim) claim.update(view, controls);
  else claim = claimAudioSession(view, controls, PLAN_SESSION_HREF);
}

function set(patch: Partial<PlanSessionState>): void {
  state = { ...state, ...patch };
  syncClaim();
  for (const listener of [...listeners]) listener();
}

function failure(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function teardown(): void {
  generation += 1;
  starting = false;
  intent = null;
  const held = lease;
  lease = null;
  if (held) void held.cancel().catch(() => undefined);
  player?.dispose();
  player = null;
  playing = null;
}

/** The current state; the same object until something changes. */
export function planSessionState(): PlanSessionState {
  return state;
}

/** Hear every change of the plan session; returns the function that stops listening. */
export function subscribePlanSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let watchingWithdrawals = false;

/** Discard personal tuning even off the plans page, preserving playback of an unmodified plan. */
function forgetCalibration(): void {
  const reset = { tuneAlpha: false, calibrationRevision: state.calibrationRevision + 1 };
  if (playing?.tuned) {
    teardown();
    set({ ...STOPPED, ...reset });
  } else {
    set(reset);
  }
}

/**
 * Make the store `accountId`'s; another account's choices are reset and its session stops.
 *
 * Signing out already stops every playing session; this also keeps one account's plan,
 * volume and background from appearing for the next one.
 */
export function adoptPlanSession(accountId: string): void {
  if (state.accountId === accountId) return;
  teardown();
  if (!watchingWithdrawals) {
    watchingWithdrawals = true;
    onWithdrawal("PUR-BIOMETRIC", forgetCalibration);
    onWithdrawal("PUR-PERSONALISE", forgetCalibration);
  }
  set({ ...choicesFor(accountId), calibrationRevision: state.calibrationRevision + 1 });
}

/** Stop the session and release its listening admission; the choices stay. */
export function stopPlanSession(): void {
  teardown();
  set(STOPPED);
}

/** Select another built-in plan, stopping a session that plays the current one. */
export function selectPlan(planId: string): void {
  stopPlanSession();
  set({ planId });
}

/** Choose whether the next session tunes its alpha scenes to the passport's alpha frequency. */
export function setPlanAlphaTuning(tuneAlpha: boolean): void {
  set({ tuneAlpha });
}

/**
 * Start `plan` once the listening allowance admits it.
 * Pass the passport revision only when the plan actually uses the personal frequency.
 *
 * `plan` is the selected plan as it will sound, already tuned when tuning was chosen. A request
 * made while a session starts or plays does nothing. A failure before admission keeps the
 * listening intent, so a retry after an uncertain network answer is not counted twice.
 */
export async function startPlanSession(
  listening: ListeningClient,
  plan: SessionPlan,
  tunedRevision?: number,
): Promise<void> {
  if (tunedRevision !== undefined && (!state.tuneAlpha || tunedRevision !== state.calibrationRevision)) return;
  if (starting || player) return;
  const totalMs = totalPlanDurationMs(plan);
  playing = { title: plan.name, durationS: totalMs / 1000, tuned: tunedRevision !== undefined };
  starting = true;
  set({ error: null, running: true });
  const started = generation;
  intent ??= crypto.randomUUID();
  try {
    const admitted = await listening.local(intent, plan.id, totalMs / 1000);
    if (started !== generation) {
      void admitted.cancel().catch(() => undefined);
      return;
    }
    lease = admitted;
    const created = createSessionPlayer(state.ambient ? { ...plan, ambient: state.ambient } : plan, {
      listeningAdmissionId: admitted.admissionId,
      onPosition: (position) => set({ position }),
      onAmbientStatus: (ambientStatus) => set({ ambientStatus }),
      onAmbientAdmission: (ambientAdmission) => set({ ambientAdmission }),
      onEnded: () => stopPlanSession(),
    });
    // A callback made while the player was being built may already have stopped this
    // start; the player is not ours then, and it must not play.
    if (started !== generation) {
      created.dispose();
      return;
    }
    created.setVolume(state.volume);
    created.setPan(state.balance);
    player = created;
    await created.start();
    if (started !== generation) return;
    set({
      monoDestination: Boolean(created.isMonoDestination),
      multichannelHost: created.getDiscreteMultichannelHost?.() ?? null,
    });
    void admitted.started().catch(() => undefined);
  } catch (error) {
    if (started !== generation) return;
    set({ error: failure(error, "Could not start the session") });
    if (lease) stopPlanSession();
    else set({ running: false });
  } finally {
    if (started === generation) starting = false;
  }
}

/** Pause a playing session or resume a paused one. */
export async function togglePlanPause(): Promise<void> {
  const current = player;
  if (!current) return;
  const resume = state.paused;
  set({ error: null });
  try {
    if (resume) await current.resume();
    else await current.pause();
    if (player === current) set({ paused: !resume });
  } catch (error) {
    set({ error: failure(error, "Could not change playback state") });
  }
}

/** Move the session to `positionMs` into the plan. */
export async function seekPlanSession(positionMs: number): Promise<void> {
  const current = player;
  if (!current) return;
  set({ error: null, seeking: true });
  try {
    await current.seek(positionMs);
  } catch (error) {
    set({ error: failure(error, "Could not seek the session") });
  } finally {
    set({ seeking: false });
  }
}

/** Set the output volume from 0 to 1, for the playing session and the next one. */
export function setPlanVolume(volume: number): void {
  set({ volume });
  player?.setVolume(volume);
}

/** Set the identity-preserving channel balance, for the playing session and the next one. */
export function setPlanBalance(balance: number): void {
  set({ balance });
  try {
    player?.setPan(balance);
    set({ error: null });
  } catch (error) {
    set({ error: failure(error, "Could not change channel balance") });
  }
}

/** Choose the optional background, applied to the playing session at once; `null` removes it. */
export function setPlanAmbient(ambient: AmbientPlanConfigV1 | null): void {
  set(ambient ? { ambient } : { ambient, ambientStatus: null, ambientAdmission: null });
  player?.setAmbient?.(ambient);
}

const unadopted = (): PlanSessionState => UNADOPTED;

/**
 * The plan session as `accountId` may see it, adopting the store for that account.
 *
 * Until the store belongs to `accountId`, the defaults are shown, never another account's
 * choices. `null` (no signed-in account) shows the defaults and adopts nothing.
 */
export function usePlanSession(accountId: string | null): PlanSessionState {
  useEffect(() => {
    if (accountId !== null) adoptPlanSession(accountId);
  }, [accountId]);
  return useSyncExternalStore(
    subscribePlanSession,
    () => (state.accountId !== null && state.accountId === accountId ? state : UNADOPTED),
    unadopted,
  );
}
