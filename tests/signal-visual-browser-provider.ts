// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native visible/background tabs without focus emulation
import { createServer } from "node:net";
import { chromium, type Browser } from "playwright";
import { PlaywrightBrowserProvider, playwright } from "@vitest/browser-playwright";
import { attachWithNativeTabs } from "./native-tabs";
import { HANGING_STEP_MS } from "../config/test/limits";

/** Reserve an ephemeral loopback port for this owned browser's debugging listener. */
async function loopbackPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (!address || typeof address === "string") throw new Error("No owned browser port was allocated.");
  return address.port;
}

class SignalBrowserProvider extends PlaywrightBrowserProvider {
  private owner: Browser | null = null;

  /** Attach to the native default context; Playwright's focus override would defeat visibility tests. */
  override async openPage(session: string, url: string, options: { parallel: boolean }): Promise<void> {
    if (!this.owner) {
      const port = await loopbackPort();
      this.owner = await chromium.launch({ channel: "chromium", headless: false, args: [`--remote-debugging-port=${port}`] });
      try {
        this.browser = await attachWithNativeTabs(port);
        this.persistentContext = this.browser.contexts()[0];
      } catch (failure) { await this.owner.close(); this.owner = null; throw failure; }
    }
    await super.openPage(session, url, options);
    await this.getCommandsContext(session).page.bringToFront();
  }

  /** Reap both the attached runner and its exclusively owned native browser. */
  override async close(): Promise<void> {
    try { await super.close(); }
    finally { await this.owner?.close(); this.owner = null; }
  }
}

/** Use native foreground/background semantics for real visibility and reduced-motion qualification. */
export function signalVisualBrowserProvider() {
  const options = { launchOptions: { channel: "chromium" }, actionTimeout: HANGING_STEP_MS };
  const provider = playwright(options);
  provider.providerFactory = project => new SignalBrowserProvider(project, options);
  return provider;
}
