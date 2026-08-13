// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Consumer output observation tests
import { describe, expect, it, vi } from "vitest";
import type { ConsumerOutputProfile } from "./api";
import {
  CONSUMER_OUTPUT_PROFILE_KEY,
  observeConsumerOutput,
  persistConsumerOutputProfile,
  readConsumerOutputProfile,
  type ConsumerOutputEnvironment,
} from "./outputCapability";

const DIGEST = "d".repeat(64);

function environment(changes: Partial<ConsumerOutputEnvironment> = {}): ConsumerOutputEnvironment {
  return {
    enumerateDevices: async () => [
      { kind: "audioinput", deviceId: "microphone-secret", label: "Mic" },
      { kind: "audiooutput", deviceId: "output-secret", label: "External DAC" },
    ],
    createAudioContext: () => ({
      sampleRate: 96_000,
      destination: { maxChannelCount: 8 },
      outputLatency: 0.02,
      close: vi.fn().mockResolvedValue(undefined),
    }),
    digest: async () => DIGEST,
    now: () => 123,
    randomId: () => "route-1",
    userAgent: "Mozilla Firefox/140",
    platform: "Linux x86_64",
    buildId: "web.test+123",
    ...changes,
  };
}

describe("observeConsumerOutput", () => {
  it("returns measured engine facts without exposing labels or raw device ids", async () => {
    let fingerprintInput = "";
    const result = await observeConsumerOutput(
      environment({
        digest: async (input) => {
          fingerprintInput = input;
          return DIGEST;
        },
      }),
    );
    expect(result).toMatchObject({
      observation_id: "obs.route-1",
      route_fingerprint: DIGEST,
      build_id: "web.test+123",
      route_state: "active",
      permission: "granted",
      sample_rate_hz: 96_000,
      max_channel_count: 8,
      output_latency_s: 0.02,
      platform_family: "linux",
      browser_family: "firefox",
    });
    expect(fingerprintInput).toContain("output-secret");
    expect(JSON.stringify(result)).not.toContain("output-secret");
    expect(JSON.stringify(result)).not.toContain("External DAC");
    expect(JSON.stringify(result)).not.toContain("microphone-secret");
  });

  it("keeps hidden labels as prompt-required instead of claiming permission", async () => {
    const result = await observeConsumerOutput(
      environment({
        enumerateDevices: async () => [
          { kind: "audiooutput", deviceId: "default", label: "" },
        ],
      }),
    );
    expect(result.permission).toBe("prompt_required");
    expect(result.route_state).toBe("active");
  });

  it("represents permission denial and unavailable audio facts without guessing", async () => {
    const result = await observeConsumerOutput(
      environment({
        enumerateDevices: async () => {
          throw new DOMException("denied", "NotAllowedError");
        },
        createAudioContext: () => {
          throw new Error("unavailable");
        },
      }),
    );
    expect(result).toMatchObject({
      permission: "denied",
      route_state: "unknown",
      sample_rate_hz: null,
      max_channel_count: null,
      output_latency_s: null,
    });
  });

  it("does not trust non-finite platform numbers", async () => {
    const result = await observeConsumerOutput(
      environment({
        createAudioContext: () => ({
          sampleRate: Number.NaN,
          destination: { maxChannelCount: 1.5 },
          outputLatency: Number.POSITIVE_INFINITY,
          close: vi.fn().mockResolvedValue(undefined),
        }),
      }),
    );
    expect(result.sample_rate_hz).toBeNull();
    expect(result.max_channel_count).toBeNull();
    expect(result.output_latency_s).toBeNull();
  });
});

describe("consumer output profile storage", () => {
  const profile = {
    schema_version: "fluctara.consumer-output-profile.v1",
    profile_id: "output.1",
    revision: 1,
    adaptation_state: "conservative",
    playback_allowed: true,
    retest_after_ms: 200,
  } as ConsumerOutputProfile;

  it("round-trips a current server profile", () => {
    persistConsumerOutputProfile(profile);
    expect(readConsumerOutputProfile(199)).toEqual(profile);
  });

  it("removes stale and malformed state instead of using it for playback", () => {
    persistConsumerOutputProfile(profile);
    expect(readConsumerOutputProfile(200)).toBeNull();
    expect(localStorage.getItem(CONSUMER_OUTPUT_PROFILE_KEY)).toBeNull();
    localStorage.setItem(CONSUMER_OUTPUT_PROFILE_KEY, "not-json");
    expect(readConsumerOutputProfile(1)).toBeNull();
    expect(localStorage.getItem(CONSUMER_OUTPUT_PROFILE_KEY)).toBeNull();
  });
});
