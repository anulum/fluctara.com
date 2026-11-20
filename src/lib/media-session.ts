// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Lock-screen and media-key controls for an active listening session

/** What the lock screen shows for one active session. */
export interface MediaSessionView {
  /** Session title shown on the lock screen and in the system media controls. */
  title: string;
  /** True while audio advances; false while paused. */
  playing: boolean;
  /** Elapsed session time in seconds. */
  positionS: number;
  /** Total session length in seconds; `0` when it is not known. */
  durationS: number;
}

/** Transport actions the lock screen may invoke; each mirrors the page's own control. */
export interface MediaSessionActions {
  /** Continue a paused session; omitted for a session that cannot pause and resume. */
  play?: () => void;
  /** Pause a playing session, or end a live one that cannot pause. */
  pause: () => void;
  /** Stop the session. */
  stop: () => void;
  /** Move to `seconds` into the session; omitted for a live session without a timeline. */
  seekTo?: (seconds: number) => void;
}

const ACTIONS: readonly MediaSessionAction[] = ["play", "pause", "stop", "seekto"];

function setHandler(session: MediaSession, action: MediaSessionAction, handler: MediaSessionActionHandler | null): void {
  try {
    session.setActionHandler(action, handler);
  } catch {
    // A browser that does not support this action keeps its default behaviour.
  }
}

/** Return the browser's media session, or `undefined` where the Media Session API is absent. */
export function mediaSessionOf(nav: Navigator): MediaSession | undefined {
  return (nav as Navigator & { mediaSession?: MediaSession }).mediaSession;
}

/**
 * Publish `title` and the transport actions on `session`; returns the function that withdraws them.
 *
 * An action the session does not offer gets no handler. A seek request without a finite time is
 * ignored. Withdrawal clears every handler, the metadata and the playback state, so the system
 * controls disappear with the session.
 */
export function bindMediaSession(session: MediaSession, title: string, actions: MediaSessionActions): () => void {
  const Metadata = (globalThis as { MediaMetadata?: typeof MediaMetadata }).MediaMetadata;
  if (Metadata) session.metadata = new Metadata({ title, artist: "Fluctara" });
  const { play, pause, stop, seekTo } = actions;
  setHandler(session, "play", play ? () => play() : null);
  setHandler(session, "pause", () => pause());
  setHandler(session, "stop", () => stop());
  setHandler(
    session,
    "seekto",
    seekTo
      ? (details) => {
          if (typeof details.seekTime === "number" && Number.isFinite(details.seekTime)) seekTo(details.seekTime);
        }
      : null,
  );
  return () => {
    for (const action of ACTIONS) setHandler(session, action, null);
    session.metadata = null;
    session.playbackState = "none";
  };
}

/** Show whether the session plays and where it is, with the position kept inside its length. */
export function showMediaPosition(session: MediaSession, view: MediaSessionView): void {
  session.playbackState = view.playing ? "playing" : "paused";
  if (!(view.durationS > 0)) return;
  try {
    session.setPositionState({
      duration: view.durationS,
      position: Math.min(Math.max(0, view.positionS), view.durationS),
      playbackRate: 1,
    });
  } catch {
    // Browsers without position state, or ones that reject it, still show the title and actions.
  }
}
