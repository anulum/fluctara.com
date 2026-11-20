// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Opt-in screen wake lock that follows the page's visibility

import type { VisibilityDocument } from "./audio-interruption";

/** Outcome of the latest request to keep the screen on. */
export type ScreenWakeState = "held" | "refused";

/** The part of a screen wake lock this module uses. */
export interface ScreenWakeSentinel {
  /** True once the lock is gone, whether released here or dropped by the browser. */
  readonly released: boolean;
  /** Let the screen turn off again. */
  release(): Promise<void>;
}

/** The browser's wake lock service. */
export interface ScreenWakeLockService {
  /** Ask the browser to keep the screen on. */
  request(type: "screen"): Promise<ScreenWakeSentinel>;
}

/** Navigator surface of the Screen Wake Lock API, which only some browsers provide. */
export interface ScreenWakeNavigator {
  /** The wake lock service; absent where the API is not implemented. */
  wakeLock?: ScreenWakeLockService;
}

/** True where the browser can be asked to keep the screen on. */
export function canKeepScreenOn(nav: ScreenWakeNavigator): boolean {
  return nav.wakeLock !== undefined;
}

/**
 * Keep the screen on while the page is visible, asking again each time it becomes visible.
 *
 * The browser drops the lock whenever the page is hidden; this asks for it again on return.
 * `onState` hears whether each request was granted. The returned function lets the screen turn
 * off and stops watching; a lock granted after that is released at once.
 */
export function keepScreenOn(
  nav: ScreenWakeNavigator,
  doc: VisibilityDocument,
  onState: (state: ScreenWakeState) => void,
): () => void {
  const service = nav.wakeLock;
  let sentinel: ScreenWakeSentinel | null = null;
  let pending = false;
  let stopped = false;
  const letGo = (lock: ScreenWakeSentinel): void => {
    void lock.release().catch(() => undefined);
  };
  const request = (): void => {
    if (!service || pending || doc.visibilityState !== "visible") return;
    if (sentinel !== null && !sentinel.released) return;
    pending = true;
    service.request("screen").then(
      (granted) => {
        pending = false;
        if (stopped) {
          letGo(granted);
          return;
        }
        sentinel = granted;
        onState("held");
      },
      () => {
        pending = false;
        if (!stopped) onState("refused");
      },
    );
  };
  doc.addEventListener("visibilitychange", request);
  request();
  return () => {
    stopped = true;
    doc.removeEventListener("visibilitychange", request);
    if (sentinel !== null && !sentinel.released) letGo(sentinel);
    sentinel = null;
  };
}
