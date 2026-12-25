// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — A synthetic Bluetooth heart-rate strap at the Web Bluetooth boundary

import type { BrowserContext, Page } from "@playwright/test";

/** What the synthetic strap reports about itself, read from the page. */
export interface SyntheticStrapState {
  /** Heart Rate Measurement notifications sent so far. */
  notifications: number;
  /** Whether notifications are running (started and not stopped). */
  notifying: boolean;
  /** Whether the GATT connection is open. */
  connected: boolean;
}

/**
 * Give every page of ``context`` a synthetic heart-rate strap behind `navigator.bluetooth`.
 *
 * Chromium's Bluetooth emulation cannot push notifications, so the strap is provided at the
 * Web Bluetooth API instead. It answers `requestDevice` with one device whose Heart Rate service
 * (`0x180D`) sends a Heart Rate Measurement (`0x2A37`) every 400 ms. Each carries an 8-bit heart
 * rate and one R–R interval in 1/1024 s (flags `0x10`), cycling through plausible resting
 * intervals, so the app's own parser, sensor bus and loop handle it as they would a real strap.
 * Its state is readable as {@link readSyntheticStrap}.
 */
export async function installSyntheticHeartRateStrap(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const rrIntervalsMs = [812, 845, 790, 868, 823, 801, 836, 857];
    const state = { notifications: 0, notifying: false, connected: false };
    let timer: number | null = null;

    const characteristic = new EventTarget() as EventTarget & {
      value: DataView | null;
      startNotifications(): Promise<unknown>;
      stopNotifications(): Promise<unknown>;
    };
    characteristic.value = null;
    characteristic.startNotifications = async () => {
      if (timer === null) {
        timer = window.setInterval(() => {
          // Keep the transport connected while the C1 test waits for a new configuration.
          if (document.documentElement.hasAttribute("data-c1-hold-notifications")) return;
          const rrMs = rrIntervalsMs[state.notifications % rrIntervalsMs.length] ?? 820;
          const rr = Math.round((rrMs * 1024) / 1000);
          const bytes = new Uint8Array([0x10, Math.round(60_000 / rrMs), rr & 0xff, rr >> 8]);
          characteristic.value = new DataView(bytes.buffer);
          state.notifications += 1;
          characteristic.dispatchEvent(new Event("characteristicvaluechanged"));
        }, 400);
      }
      state.notifying = true;
      // A strap may already notify while the browser still awaits the pairing result.
      if (document.documentElement.hasAttribute("data-c3-hold-pairing")) {
        await new Promise<void>((resolve) => {
          window.addEventListener("c3-release-pairing", () => resolve(), { once: true });
        });
      }
      return characteristic;
    };
    characteristic.stopNotifications = async () => {
      if (timer !== null) window.clearInterval(timer);
      timer = null;
      state.notifying = false;
      return characteristic;
    };

    const service = { getCharacteristic: async () => characteristic };
    const gatt = {
      get connected() {
        return state.connected;
      },
      connect: async () => {
        state.connected = true;
        return { getPrimaryService: async () => service };
      },
      disconnect: () => {
        void characteristic.stopNotifications();
        state.connected = false;
      },
    };
    const device = Object.assign(new EventTarget(), {
      id: "c3-synthetic-strap",
      name: "Chain C3 synthetic strap",
      gatt,
    });

    Object.defineProperty(navigator, "bluetooth", {
      configurable: true,
      value: {
        requestDevice: async () => device,
        getAvailability: async () => true,
      },
    });
    Object.defineProperty(window, "__syntheticStrap", { value: state });
  });
}

/** Read the synthetic strap's state from ``page``. */
export async function readSyntheticStrap(page: Page): Promise<SyntheticStrapState> {
  return page.evaluate(
    () => ({ ...(window as unknown as { __syntheticStrap: SyntheticStrapState }).__syntheticStrap }),
  );
}
