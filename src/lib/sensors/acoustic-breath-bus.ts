// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Isolated in-browser SensorBus channel for local acoustic breath events

import type { AcousticBreathSignalFrameV1, AcousticBreathTelemetry } from "./acoustic-breath-frame";

/** Event published onto the local in-browser acoustic breath SensorBus. */
export interface LocalAcousticBreathEvent {
  /** Validated scalar breath telemetry tick. */
  telemetry: AcousticBreathTelemetry;
  /** Canonical fluctara.frame.v1 SignalFrame carrying 25 ms macro timing uncertainty. */
  frame: AcousticBreathSignalFrameV1;
}

/** In-browser publish/subscribe SensorBus channel for local acoustic breath frames. */
export interface LocalAcousticBreathBus {
  /** Publish a validated acoustic breath event to all subscribed local consumers. */
  publish(event: LocalAcousticBreathEvent): void;
  /** Subscribe to local acoustic breath events and clear notifications; returns exact unsubscribe. */
  subscribe(listener: (event: LocalAcousticBreathEvent | null) => void): () => void;
  /** Clear the retained latest event and notify subscribers that capture has stopped. */
  clear(): void;
  /** Read the most recent published event, or null when idle/stopped. */
  latest(): LocalAcousticBreathEvent | null;
  /** Total count of events published on this bus instance since creation or last clear. */
  publishedCount(): number;
}

/**
 * Create an isolated in-browser SensorBus channel for local acoustic breath frames.
 *
 * All events remain strictly in browser memory with zero network egress.
 *
 * @returns LocalAcousticBreathBus publish/subscribe channel.
 */
export function createLocalAcousticBreathBus(): LocalAcousticBreathBus {
  let latestEvent: LocalAcousticBreathEvent | null = null;
  let count = 0;
  const listeners = new Set<(event: LocalAcousticBreathEvent | null) => void>();

  return {
    publish(event: LocalAcousticBreathEvent): void {
      latestEvent = event;
      count += 1;
      for (const listener of listeners) {
        listener(event);
      }
    },
    subscribe(listener: (event: LocalAcousticBreathEvent | null) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear(): void {
      latestEvent = null;
      count = 0;
      for (const listener of listeners) {
        listener(null);
      }
    },
    latest(): LocalAcousticBreathEvent | null {
      return latestEvent;
    },
    publishedCount(): number {
      return count;
    },
  };
}

/** Shared in-browser SensorBus channel connecting AcousticBreathPanel to local /breathe consumers. */
export const localAcousticBreathBus: LocalAcousticBreathBus = createLocalAcousticBreathBus();
