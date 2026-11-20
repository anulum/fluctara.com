// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio session category and recovery after system interruptions

/** Context surface the recovery watches: its state, `resume()` and its `statechange` events. */
export interface InterruptibleContext extends EventTarget {
  /** Current state; WebKit adds `"interrupted"` to the standard states. */
  readonly state: string;
  /** Resume rendering after an interruption. */
  resume(): Promise<void>;
}

/** Document surface used to notice the page becoming visible again. */
export interface VisibilityDocument extends EventTarget {
  /** `"visible"` while the page is shown. */
  readonly visibilityState: string;
}

/** The page's audio session from the Audio Session API. */
export interface AudioSession {
  /** How the platform treats the page's audio, such as `"auto"` or `"playback"`. */
  type: string;
}

/** Navigator surface of the Audio Session API, which only some browsers provide. */
export interface AudioSessionNavigator {
  /** The page's audio session; absent where the API is not implemented. */
  audioSession?: AudioSession;
}

/**
 * Ask the platform to treat this page's audio as playback.
 *
 * On iOS a playback session keeps sounding with the ringer switch on silent and after the
 * screen locks. Browsers without the Audio Session API are left unchanged.
 */
export function requestPlaybackAudioSession(nav: AudioSessionNavigator): void {
  if (nav.audioSession) nav.audioSession.type = "playback";
}

/**
 * Resume `context` after a system interruption while `shouldResume()` says playback is wanted.
 *
 * An interruption is either WebKit's `"interrupted"` state (a call, an alarm, another app taking
 * the audio) or a suspension the player did not ask for. When WebKit ends an interruption by
 * moving to `"suspended"`, or when the page becomes visible again, the context is resumed. A
 * suspension the player made itself (pause) happens while `shouldResume()` is false and is never
 * undone here. Returns the function that stops watching.
 */
export function watchAudioInterruptions(
  context: InterruptibleContext,
  shouldResume: () => boolean,
  doc: VisibilityDocument,
): () => void {
  let interrupted = false;
  const tryResume = () => {
    if (!interrupted || !shouldResume() || context.state === "running" || context.state === "closed") return;
    void context.resume().catch(() => undefined);
  };
  const onState = () => {
    if (context.state === "interrupted") {
      interrupted = true;
    } else if (context.state === "running") {
      interrupted = false;
    } else if (context.state === "suspended") {
      if (interrupted) tryResume();
      else if (shouldResume()) interrupted = true;
    }
  };
  const onVisibility = () => {
    if (doc.visibilityState === "visible") tryResume();
  };
  context.addEventListener("statechange", onState);
  doc.addEventListener("visibilitychange", onVisibility);
  return () => {
    context.removeEventListener("statechange", onState);
    doc.removeEventListener("visibilitychange", onVisibility);
  };
}
