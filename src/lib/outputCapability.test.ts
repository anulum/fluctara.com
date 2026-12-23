// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Consumer output observation tests
import { createHash } from "node:crypto";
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
    expect(JSON.parse(fingerprintInput)).toEqual({ routes: ["output-secret"], sampleRate: 96_000, channels: 8 });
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

  it("takes no microphone for an output", async () => {
    const microphone = { kind: "audioinput", deviceId: "microphone-secret", label: "Mic" };
    const result = await observeConsumerOutput(environment({ enumerateDevices: async () => [microphone], createAudioContext: undefined }));
    expect(result).toMatchObject({ route_state: "unknown", permission: "prompt_required" });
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

  it("reads the base latency of an engine that reports no output latency, and no route from an empty list", async () => {
    const engine = { sampleRate: 48_000, destination: { maxChannelCount: 2 }, close: async () => undefined };
    const base = await observeConsumerOutput(environment({
      enumerateDevices: async () => [], createAudioContext: () => ({ ...engine, baseLatency: 0.005 }),
    }));
    expect(base).toMatchObject({ output_latency_s: 0.005, route_state: "active", permission: "prompt_required" });
    const silent = await observeConsumerOutput(environment({ createAudioContext: () => engine }));
    expect(silent).toMatchObject({ output_latency_s: null, sample_rate_hz: 48_000 });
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

describe("observeConsumerOutput in this runtime", () => {
  it("states what the runtime reports and hashes exactly those facts", async () => {
    expect(navigator.mediaDevices).toBeUndefined();
    expect(window.AudioContext).toBeUndefined();
    const before = Date.now();
    const result = await observeConsumerOutput();
    const facts = JSON.stringify({ routes: [], sampleRate: null, channels: null });
    expect(result).toMatchObject({
      route_fingerprint: createHash("sha256").update(facts).digest("hex"),
      build_id: "web.unknown", route_state: "unknown", permission: "unavailable",
      sample_rate_hz: null, max_channel_count: null, output_latency_s: null, browser_family: "other",
    });
    expect(result.observation_id).toMatch(/^obs\.[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(result.observed_at_ms).toBeGreaterThanOrEqual(before);
    expect(result.observed_at_ms).toBeLessThanOrEqual(Date.now());
    expect((await observeConsumerOutput()).observation_id).not.toBe(result.observation_id);
  });

  it("orders the routes before it hashes them", async () => {
    const routes = ["b", "a"].map((deviceId) => ({ kind: "audiooutput", deviceId, label: "" }));
    const fingerprint = async (devices: typeof routes) =>
      (await observeConsumerOutput(environment({ digest: undefined, enumerateDevices: async () => devices }))).route_fingerprint;
    expect(await fingerprint(routes)).toBe(await fingerprint([...routes].reverse()));
  });

  it("names a failed device list unavailable and an identifier without a usable start unknown", async () => {
    const result = await observeConsumerOutput(environment({
      enumerateDevices: async () => { throw new Error("no device service"); },
      createAudioContext: undefined, buildId: "+", platform: "PlayStation", userAgent: "",
    }));
    expect(result).toMatchObject({
      permission: "unavailable", route_state: "unknown", build_id: "unknown", platform_family: "other", browser_family: null,
    });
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
    expect(readConsumerOutputProfile()).toBeNull();
    localStorage.setItem(CONSUMER_OUTPUT_PROFILE_KEY, "not-json");
    expect(readConsumerOutputProfile(1)).toBeNull();
    expect(localStorage.getItem(CONSUMER_OUTPUT_PROFILE_KEY)).toBeNull();
  });
});
