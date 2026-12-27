// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Attach to an owned browser whose background tabs really become hidden
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { chromium, type Browser } from "playwright";
import { WebSocket, WebSocketServer } from "ws";
import { HANGING_STEP_MS } from "../config/test/limits";

/**
 * Attach to the browser that listens for debugging on a loopback port, without Playwright's focus emulation.
 *
 * Since 1.66 Playwright turns the emulation on even with `noDefaults`, and an emulated page stays visible behind
 * another tab. A relay on loopback passes every message on and changes only the one that switches the emulation.
 * It ends with the connection.
 */
export async function attachWithNativeTabs(port: number): Promise<Browser> {
  const version = await fetch(`http://127.0.0.1:${port}/json/version`);
  const { webSocketDebuggerUrl } = await version.json() as { webSocketDebuggerUrl: string };
  const relay = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(relay, "listening");
  relay.on("connection", client => {
    const target = new WebSocket(webSocketDebuggerUrl);
    const opened = once(target, "open");
    client.on("message", async data => {
      const message = JSON.parse(String(data)) as { method?: string; params?: object };
      if (message.method === "Emulation.setFocusEmulationEnabled") message.params = { enabled: false };
      await opened;
      target.send(JSON.stringify(message));
    });
    target.on("message", data => client.send(String(data)));
    client.on("close", () => target.close());
    target.on("close", () => client.close());
  });
  try {
    const { port: relayPort } = relay.address() as AddressInfo;
    const browser = await chromium.connectOverCDP(`ws://127.0.0.1:${relayPort}`, { noDefaults: true, timeout: HANGING_STEP_MS });
    browser.on("disconnected", () => relay.close());
    return browser;
  } catch (failure) { relay.close(); throw failure; }
}
