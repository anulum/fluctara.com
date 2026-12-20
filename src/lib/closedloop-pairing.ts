// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Admission and cancellation of a single closed-loop sensor transport

import type { BrowserSensorSession } from "./sensor-bus";

/** Keep an in-flight device chooser separate from the currently admitted sensor. */
export class ClosedLoopPairing {
  private pending: { mount: number; controller: AbortController } | null = null;

  /** Cancel the pending connection, optionally only for the page that opened it. */
  cancel(mount?: number): void {
    if (this.pending && (mount === undefined || this.pending.mount === mount)) {
      const { controller } = this.pending;
      this.pending = null;
      controller.abort();
    }
  }

  /** Publish a candidate only after the previous sensor drains and ownership is rechecked. */
  async pair(
    mount: number,
    connect: (signal: AbortSignal) => Promise<BrowserSensorSession>,
    detachPrevious: () => BrowserSensorSession | null,
    install: (session: BrowserSensorSession) => void,
    report: (error: unknown) => void,
  ): Promise<void> {
    this.cancel();
    const controller = new AbortController();
    this.pending = { mount, controller };
    const { signal } = controller;
    try {
      const candidate = await connect(signal);
      if (signal.aborted) {
        await candidate.disconnect();
        return;
      }
      // Cancellation must not surface a stale disconnect error to the next account.
      const release = () => { void candidate.disconnect().catch(() => undefined); };
      signal.addEventListener("abort", release, { once: true });
      try {
        const previous = detachPrevious();
        if (previous) await previous.disconnect();
        if (!signal.aborted) install(candidate);
      } catch (error) {
        if (!signal.aborted) await candidate.disconnect();
        throw error;
      } finally {
        signal.removeEventListener("abort", release);
      }
    } catch (error) {
      if (!signal.aborted) report(error);
    } finally {
      if (this.pending?.controller === controller) this.pending = null;
    }
  }
}
