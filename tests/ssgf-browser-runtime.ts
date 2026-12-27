// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared isolated-account runtime for geometry browsers
import { cymaticsBrowserCommands, installCymaticsTransport } from "./cymatics-browser-runtime";
import type { BrowserCommandContext } from "vitest/node";
import type { Download } from "@playwright/test";
import { PlaywrightBrowserProvider, playwright } from "@vitest/browser-playwright";
import { HANGING_STEP_MS } from "../config/test/limits";

type StreamFault = "none" | "json" | "frame" | "initial-count" | "audio" | "extra-log" |
  "incomplete" | "completion" | "refusal" | "mid-batch-refusal" | "unsolicited" | "timeout" | "disconnect";
const socketFaults = new WeakMap<BrowserCommandContext["context"], { mode: StreamFault; frames: number }>();
const downloads = new WeakMap<BrowserCommandContext["page"], Promise<Download>>();

/** Arm an actual browser download before its deliberate UI action. */
async function prepareSsgfDownload({ page }: BrowserCommandContext): Promise<void> {
  if (downloads.has(page)) throw new Error("This page already owns a pending download.");
  downloads.set(page, page.waitForEvent("download", { timeout: HANGING_STEP_MS }));
}

/** Read and remove only the downloaded file owned by this exact page. */
async function readSsgfDownload({ page }: BrowserCommandContext): Promise<{ filename: string; receipt: unknown }> {
  const pending = downloads.get(page);
  if (!pending) throw new Error("No geometry download was requested.");
  downloads.delete(page);
  const download = await pending;
  try {
    const stream = await download.createReadStream();
    if (!stream) throw new Error("The actual geometry download is unavailable.");
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    return { filename: download.suggestedFilename(), receipt: JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown };
  } finally { await download.delete(); }
}

/** Install interception before the test iframe exists, as required by Playwright. */
async function installStreamTransport(context: BrowserCommandContext["context"]): Promise<void> {
  if (socketFaults.has(context)) return;
  const fault = { mode: "none" as StreamFault, frames: 0 };
  socketFaults.set(context, fault);
  await context.routeWebSocket((url) => url.pathname === "/ws/ssgf", (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) => {
      fault.frames += 1;
      const row = JSON.parse(String(message)) as Record<string, unknown>;
      if (fault.mode === "disconnect") { server.close({ code: 1011, reason: "Owned transport fault" }); socket.close({ code: 1011, reason: "Owned transport fault" }); return; }
      if (fault.mode === "timeout") return;
      if (fault.mode === "json") { socket.send("{"); return; }
      if (fault.mode === "frame") { socket.send(JSON.stringify({ ...row, type: "unsupported" })); return; }
      if (fault.mode === "initial-count" && row.type === "initialized") row.step_count = 1;
      if (fault.mode === "audio" && row.type === "audio_mapping") row.data = null;
      if (fault.mode === "refusal") { socket.send(JSON.stringify({ ...row, type: "error", code: "__proto__" })); return; }
      if (fault.mode === "incomplete" && row.type === "ssgf_step_log") return;
      if (fault.mode === "completion" && row.type === "step_complete") row.steps = 99;
      socket.send(JSON.stringify(row));
      if (fault.mode === "extra-log" && row.type === "ssgf_step_log") socket.send(JSON.stringify(row));
      if (fault.mode === "mid-batch-refusal" && row.type === "ssgf_step_log") socket.send('{"type":"error","code":"not_initialized"}');
      if (fault.mode === "unsolicited") socket.send(JSON.stringify(row));
    });
  });
}

/** Damage only selected negative receipts; successful frames always originate in Rust. */
async function faultSsgfStream({ context }: BrowserCommandContext, mode: StreamFault): Promise<void> {
  const fault = socketFaults.get(context);
  if (!fault) throw new Error("The SSGF browser transport was not installed before navigation.");
  fault.mode = mode; fault.frames = 0;
}

/** Count actual backend frames before admitting a deliberately timed-out transport. */
async function observedSsgfFrames({ context }: BrowserCommandContext): Promise<number> {
  return socketFaults.get(context)?.frames ?? 0;
}

class SsgfBrowserProvider extends PlaywrightBrowserProvider {
  override async openPage(session: string, url: string, options: { parallel: boolean }): Promise<void> {
    await super.openPage(session, "about:blank", options);
    const { page, context } = this.getCommandsContext(session);
    await installStreamTransport(context);
    await installCymaticsTransport(context);
    await page.goto(url, { timeout: 0 });
  }
}

/** Native Chromium provider with the actual geometry transport installed before tests. */
export function ssgfBrowserProvider() {
  const options = { launchOptions: { channel: "chromium" }, actionTimeout: HANGING_STEP_MS };
  const provider = playwright(options);
  provider.providerFactory = (project) => new SsgfBrowserProvider(project, options);
  return provider;
}

/** Reuse the qualified owned server and cookie installer; geometry routes stay real. */
export const ssgfBrowserCommands = { selectCymaticsAccount: cymaticsBrowserCommands.selectCymaticsAccount, faultSsgfStream, observedSsgfFrames, prepareSsgfDownload, readSsgfDownload };
export { default } from "./cymatics-browser-runtime";

declare module "vitest/browser" {
  interface BrowserCommands {
    faultSsgfStream(mode: StreamFault): Promise<void>;
    observedSsgfFrames(): Promise<number>;
    prepareSsgfDownload(): Promise<void>;
    readSsgfDownload(): Promise<{ filename: string; receipt: unknown }>;
  }
}
