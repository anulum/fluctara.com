// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Consumer output observation in a real browser
import { describe, expect, it } from "vitest";
import { observeConsumerOutput } from "./outputCapability";

/** What the audio engine of this browser reports when it is opened directly. */
async function engine(): Promise<{ sample_rate_hz: number; max_channel_count: number }> {
  const context = new AudioContext();
  const facts = { sample_rate_hz: context.sampleRate, max_channel_count: context.destination.maxChannelCount };
  await context.close();
  return facts;
}

describe("observeConsumerOutput in the browser", () => {
  it("reports the engine and the routes that the browser itself names", async () => {
    const routes = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "audiooutput");
    const result = await observeConsumerOutput();
    expect(result).toMatchObject({
      ...await engine(), route_state: "active", route_kind_authority: "platform_reported", browser_family: "chrome",
      permission: routes.some((device) => device.label.trim()) ? "granted" : "prompt_required",
    });
    expect(result.output_latency_s).toBeGreaterThanOrEqual(0);
    expect(result.route_fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect((await observeConsumerOutput()).route_fingerprint).toBe(result.route_fingerprint);
  });

  it("opens the engine under its former name, as Safari named it before version 14.1", async () => {
    const former = await observeConsumerOutput({ page: { navigator, webkitAudioContext: AudioContext } });
    expect(former).toMatchObject({ ...await engine(), route_state: "active", browser_family: "chrome" });
  });
});
