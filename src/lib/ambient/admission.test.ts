// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Server-decided bed level: request, header and custody
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { nativePackets } from "../../../tests/ambient/fixtures";
import { processor } from "../../../tests/ambient/processor";
import { carrierOf, wireSceneBody } from "./carrier";
import type { WireCarrier, WireSceneBody } from "./carrier";
import { REQUEST_ONLY_FIELDS, validateAmbientRequest } from "./contracts";
import type { AmbientRequest, AmbientRequestV2 } from "./contracts";
import { AmbientIntegrityError, parseAmbientPacket } from "./packet";
import { AmbientController } from "./controller";
import type { AmbientStatus } from "./controller";
import { scene as buildScene, DEFAULT_MASTER_VOLUME } from "../session-plans";
import type { SceneBody, SessionPlan } from "../session-plans";
import { admitBed, carrierWorstCasePeak, maxAdmissibleBedGainDb } from "./headroom";
import { MIN_BED_GAIN_DB } from "./bed-adapter";
import { HANGING_STEP_MS } from "../../../config/test/limits";

const fixture = nativePackets[0];

/**
 * The parity fixture, pinned by content.
 *
 * The backend carries a byte-identical copy at `tests/fixtures/` and asserts the
 * same digest. The two repositories share no CI and nothing else compares the
 * copies, so editing either one to suit a changed implementation fails on that
 * side's digest instead of letting the two verdicts quietly diverge.
 */
const FIXTURE_SHA256 = "86e3611017401206acc680f58df9f4c548b40146707d477eeb95fffebb883b43";

interface ParityCase {
  name: string;
  carrier: WireCarrier;
  requested_gain_db: number;
  expected: {
    carrier_peak_linear: number;
    carrier_peak_at_seconds: number;
    overlapping_scenes: number;
    max_admissible_bed_gain_db: number | null;
    outcome: string;
    gain_db: number | null;
  };
}

/**
 * Read the shared parity fixture, refusing a copy that is not the pinned one.
 *
 * @returns Every recorded case, carrier and expected verdict together.
 */
function parityCases(): ParityCase[] {
  const raw = readFileSync(resolve(process.cwd(), "tests/fixtures/ambient_carrier_headroom.json"));
  expect(createHash("sha256").update(raw).digest("hex")).toBe(FIXTURE_SHA256);
  return JSON.parse(raw.toString("utf-8")).cases as ParityCase[];
}

/**
 * Rebuild a fixture case as the plan the player would actually hold.
 *
 * The fixture stores the carrier in the wire shape both languages read; this
 * turns it back into a `SessionPlan` so the client policy is exercised through
 * its real input rather than through a shape invented for the test.
 *
 * @param entry - One case from the parity fixture.
 * @returns The plan that carrier describes.
 */
function planOf(entry: ParityCase): SessionPlan {
  const scenes = entry.carrier.scenes.map((wire, index) => {
    const built = buildScene(`s${index}`, `s${index}`, playerSceneBody(wire.body),
      { durationMs: wire.duration_ms, transitionInMs: wire.transition_in_ms });
    return { ...built, transitionCurve: wire.transition_curve };
  });
  return { id: "p", name: "p", description: "", targetLayer: 1, scenes,
    loop: entry.carrier.loop, masterVolume: DEFAULT_MASTER_VOLUME };
}

/**
 * Turn a wire body back into the player's own, the inverse of `wireSceneBody`.
 *
 * Written as an exhaustive switch on the discriminant rather than an index into
 * an untyped record, so a body the player gains has to be handled here instead of
 * arriving as `undefined` fields at run time.
 *
 * @param body - The body as the wire contract carries it.
 * @returns The same body in the player's own shape.
 */
function playerSceneBody(body: WireSceneBody): SceneBody {
  switch (body.type) {
    case "binaural":
      return { type: "binaural", carrierHz: body.carrier_hz, beatHz: body.beat_hz,
        amplitude: body.amplitude };
    case "isochronic":
      return { type: "isochronic", carrierHz: body.carrier_hz, pulseHz: body.pulse_hz,
        amplitude: body.amplitude, dutyCycle: body.duty_cycle };
    case "solfeggio":
      return { type: "solfeggio", frequencyHz: body.frequency_hz, amplitude: body.amplitude };
    case "noise":
      return { type: "noise", color: body.color, amplitude: body.amplitude };
  }
}

describe("the peak policy both sides run", () => {
  it("reaches the recorded verdict on every fixture case, to the last bit", () => {
    // Exact equality, not a tolerance: the fade tables are float32 on both sides
    // and the arithmetic over them is IEEE-754 double, so there is nothing left
    // to disagree about. A tolerance here would have hidden the one bug this
    // fixture already caught — a port computing its tables in double.
    for (const entry of parityCases()) {
      const plan = planOf(entry);
      const peak = carrierWorstCasePeak(plan);
      const admission = admitBed(plan, entry.requested_gain_db, MIN_BED_GAIN_DB);
      expect(peak.linear, entry.name).toBe(entry.expected.carrier_peak_linear);
      expect(peak.atSeconds, entry.name).toBe(entry.expected.carrier_peak_at_seconds);
      expect(peak.overlappingScenes, entry.name).toBe(entry.expected.overlapping_scenes);
      expect(maxAdmissibleBedGainDb(plan), entry.name).toBe(entry.expected.max_admissible_bed_gain_db);
      expect(admission.outcome, entry.name).toBe(entry.expected.outcome);
      expect(admission.outcome === "refused" ? null : admission.gainDb, entry.name)
        .toBe(entry.expected.gain_db);
    }
  });
});

describe("declaring the carrier", () => {
  const plan: SessionPlan = {
    id: "p", name: "p", description: "", targetLayer: 1, loop: true,
    masterVolume: DEFAULT_MASTER_VOLUME,
    scenes: [
      buildScene("a", "a", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.3 },
        { durationMs: 30_000, transitionInMs: 2_000 }),
      buildScene("b", "b", { type: "noise", color: "pink", amplitude: 0.2 },
        { durationMs: 30_000, transitionInMs: 2_000 }),
    ],
  };

  it("carries what the peak walk reads and nothing that identifies the listener", () => {
    const carrier = carrierOf(plan);
    expect(carrier.loop).toBe(true);
    expect(carrier.scenes).toHaveLength(2);
    expect(Object.keys(carrier.scenes[0])).toEqual(
      ["duration_ms", "transition_in_ms", "transition_curve", "body"]);
    expect(JSON.stringify(carrier)).not.toContain("targetLayer");
    expect(JSON.stringify(carrier)).not.toContain("masterVolume");
  });

  it("re-keys every body the player can render", () => {
    expect(wireSceneBody({ type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.3 }))
      .toEqual({ type: "binaural", carrier_hz: 200, beat_hz: 10, amplitude: 0.3 });
    expect(wireSceneBody({ type: "isochronic", carrierHz: 300, pulseHz: 8, amplitude: 0.3, dutyCycle: 0.5 }))
      .toEqual({ type: "isochronic", carrier_hz: 300, pulse_hz: 8, amplitude: 0.3, duty_cycle: 0.5 });
    expect(wireSceneBody({ type: "solfeggio", frequencyHz: 528, amplitude: 0.3 }))
      .toEqual({ type: "solfeggio", frequency_hz: 528, amplitude: 0.3 });
    expect(wireSceneBody({ type: "noise", color: "pink", amplitude: 0.2 }))
      .toEqual({ type: "noise", color: "pink", amplitude: 0.2 });
  });
});

describe("the v2 request", () => {
  function request(overrides: Partial<AmbientRequestV2> = {}): AmbientRequestV2 {
    return {
      schema_version: "fluctara.ambient-chunk-request.v2",
      source_id: "procedural-gentle-rain", source_version: "1.0.0",
      sample_rate_hz: 48000, start_frame: 0, frame_count: 96000,
      request_id: "r1", playback_epoch: 1, selection_revision: 2,
      bed_gain_db: -18,
      carrier: { loop: false, scenes: [{ duration_ms: 60_000, transition_in_ms: 2_000,
        transition_curve: "raised-cosine",
        body: { type: "binaural", carrier_hz: 200, beat_hz: 10, amplitude: 0.3 } }] },
      ...overrides,
    };
  }

  it("accepts a well-formed declaration", () => {
    expect(() => validateAmbientRequest(request())).not.toThrow();
  });

  it("refuses a level that is not an attenuation", () => {
    expect(() => validateAmbientRequest(request({ bed_gain_db: 6 }))).toThrow();
    expect(() => validateAmbientRequest(request({ bed_gain_db: MIN_BED_GAIN_DB - 1 }))).toThrow();
    expect(() => validateAmbientRequest(request({ bed_gain_db: Number.NaN }))).toThrow();
  });

  it("refuses a carrier the server would refuse, rather than sending it", () => {
    const bad: Record<string, unknown>[] = [
      { duration_ms: 0, transition_in_ms: 0, transition_curve: "linear",
        body: { type: "binaural", carrier_hz: 200, beat_hz: 10, amplitude: 0.3 } },
      { duration_ms: 500, transition_in_ms: 501, transition_curve: "linear",
        body: { type: "binaural", carrier_hz: 200, beat_hz: 10, amplitude: 0.3 } },
      { duration_ms: 500, transition_in_ms: 0, transition_curve: "equal-power",
        body: { type: "binaural", carrier_hz: 200, beat_hz: 10, amplitude: 0.3 } },
      { duration_ms: 500, transition_in_ms: 0, transition_curve: "linear",
        body: { type: "binaural", carrier_hz: 200, beat_hz: 10, amplitude: 0 } },
    ];
    for (const scene of bad) {
      const carrier = { loop: false, scenes: [scene] } as unknown as AmbientRequestV2["carrier"];
      expect(() => validateAmbientRequest(request({ carrier }))).toThrow();
    }
    expect(() => validateAmbientRequest(
      request({ carrier: { loop: false, scenes: [] } }))).toThrow();
  });

  it("refuses a carrier that is not a carrier at all", () => {
    for (const carrier of [null, undefined, "carrier", [], { loop: "yes", scenes: [] }]) {
      expect(() => validateAmbientRequest(
        request({ carrier: carrier as unknown as AmbientRequestV2["carrier"] }))).toThrow();
    }
  });

  it("still accepts a v1 request unchanged", () => {
    const full = request();
    const rest = Object.fromEntries(Object.entries(full)
      .filter(([key]) => key !== "carrier" && key !== "bed_gain_db"));
    expect(() => validateAmbientRequest(
      { ...rest, schema_version: "fluctara.ambient-chunk-request.v1" } as AmbientRequest))
      .not.toThrow();
  });
});

describe("matching a header to the request that asked", () => {
  /**
   * Wrap a header around the captured PCM, leaving the payload untouched.
   *
   * @param header - Header to encode ahead of the fixture's own bytes.
   * @returns A complete packet the decoder can be given.
   */
  function packetWith(header: Record<string, unknown>): ArrayBuffer {
    const encoded = new TextEncoder().encode(JSON.stringify(header));
    const length = new DataView(fixture.packet).getUint32(0, true);
    const packet = new Uint8Array(4 + encoded.length + fixture.request.frame_count * 4);
    new DataView(packet.buffer).setUint32(0, encoded.length, true);
    packet.set(encoded, 4);
    packet.set(new Uint8Array(fixture.packet, length + 4), encoded.length + 4);
    return packet.buffer;
  }

  /**
   * Decode the captured packet's own header.
   *
   * @returns The v1 header exactly as the backend wrote it.
   */
  function v1Header(): Record<string, unknown> {
    const length = new DataView(fixture.packet).getUint32(0, true);
    return JSON.parse(new TextDecoder().decode(new Uint8Array(fixture.packet, 4, length)));
  }

  /**
   * Build the v2 request the captured interval would have been asked for.
   *
   * @param gainDb - Level the plan asks for.
   * @returns A request declaring a carrier and that level.
   */
  function v2Request(gainDb = -18): AmbientRequestV2 {
    return { ...fixture.request, schema_version: "fluctara.ambient-chunk-request.v2",
      bed_gain_db: gainDb,
      carrier: { loop: false, scenes: [{ duration_ms: 60_000, transition_in_ms: 2_000,
        transition_curve: "raised-cosine",
        body: { type: "binaural", carrier_hz: 200, beat_hz: 10, amplitude: 0.3 } }] } };
  }

  beforeEach(() => vi.stubGlobal("crypto", webcrypto));

  it("accepts a v2 header carrying the level that was granted", async () => {
    const header = { ...v1Header(), schema_version: "fluctara.ambient-chunk.v2",
      admitted_bed_gain_db: -24 };
    const chunk = await parseAmbientPacket(packetWith(header), v2Request(), fixture.source);
    expect(chunk.header.schema_version).toBe("fluctara.ambient-chunk.v2");
  });

  it("refuses a v1 header answering a v2 request", async () => {
    // A server that ignored the declared carrier enforced nothing about the
    // level, so the bed would play at a number no policy ever agreed to.
    await expect(parseAmbientPacket(packetWith(v1Header()), v2Request(), fixture.source))
      .rejects.toThrow(AmbientIntegrityError);
  });

  it("refuses a v2 header answering a v1 request", async () => {
    const header = { ...v1Header(), schema_version: "fluctara.ambient-chunk.v2",
      admitted_bed_gain_db: -24 };
    await expect(parseAmbientPacket(packetWith(header), fixture.request, fixture.source))
      .rejects.toThrow(AmbientIntegrityError);
  });

  it("refuses a level louder than the one that was asked for", async () => {
    // The only direction that matters: a server may grant a bed less room than
    // the plan wanted, never more.
    const header = { ...v1Header(), schema_version: "fluctara.ambient-chunk.v2",
      admitted_bed_gain_db: -6 };
    await expect(parseAmbientPacket(packetWith(header), v2Request(-18), fixture.source))
      .rejects.toThrow(AmbientIntegrityError);
  });

  it("refuses a level below what the contract can express, or no level at all", async () => {
    for (const admitted of [MIN_BED_GAIN_DB - 1, Number.NaN, undefined]) {
      const header = { ...v1Header(), schema_version: "fluctara.ambient-chunk.v2",
        admitted_bed_gain_db: admitted };
      await expect(parseAmbientPacket(packetWith(header), v2Request(), fixture.source))
        .rejects.toThrow(AmbientIntegrityError);
    }
  });
});

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("custody under a server-decided level", () => {
  /**
   * Serve synthetic packets for whatever interval custody asks for.
   *
   * The native fixture sits at the very end of its approved window, so exactly
   * one chunk fits inside it and a second can never be requested. The level a
   * server admits is agreed between chunks, so proving custody holds one answer
   * across them needs a source that can serve more than one — hence packets built
   * here, with silent PCM and a real digest over it, rather than a captured one.
   *
   * @param admitted - Level to grant, or null to answer with a v1 header.
   * @param options - `steady` grants the same level to every chunk instead of
   * changing it after the first, which is the ordinary case rather than the fault;
   * `hold` withholds every response until `release` is called, so a chunk can be
   * made to arrive after the custody that asked for it has ended.
   * @returns The controller under test and what it did.
   */
  function setup(admitted: number | null, options: { steady?: boolean; hold?: boolean } = {}) {
    vi.stubGlobal("crypto", webcrypto);
    const context = Object.assign(new EventTarget(),
      { sampleRate: 44100, currentTime: 0, state: "running" });
    const host = processor(44100);
    const port = {
      onmessage: null as ((event: MessageEvent) => void) | null,
      postMessage(message: Record<string, unknown>, transfer: Transferable[] = []) {
        const count = host.reports.length;
        host.send(structuredClone(message, { transfer }));
        for (const data of host.reports.slice(count)) {
          port.onmessage?.(new MessageEvent("message", { data }));
        }
      },
      close: vi.fn(),
    };
    const node = { port, disconnect: vi.fn() };
    const states: AmbientStatus[] = [];
    const levels: number[] = [];
    const bodies: Record<string, unknown>[] = [];
    let settled = false;
    let open: (() => void) | undefined;
    const held = new Promise<void>((resolve) => { open = resolve; });
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const request = JSON.parse(String(init.body));
      const place = bodies.push(request);
      if (options.hold) await held;
      const payload = new Uint8Array(request.frame_count * 4);
      const digest = await webcrypto.subtle.digest("SHA-256", payload);
      const header: Record<string, unknown> = {
        source_id: request.source_id, source_version: request.source_version,
        sample_rate_hz: request.sample_rate_hz, start_frame: request.start_frame,
        frame_count: request.frame_count, request_id: request.request_id,
        playback_epoch: request.playback_epoch,
        selection_revision: request.selection_revision,
        schema_version: "fluctara.ambient-chunk.v1",
        kind: fixture.source.kind, seed: fixture.source.seed,
        generator_version: fixture.source.generator_version,
        approved_use_window_seconds: fixture.source.approved_use_window_seconds,
        channels: 1, encoding: "f32le",
        pcm_sha256: Array.from(new Uint8Array(digest),
          (byte) => byte.toString(16).padStart(2, "0")).join(""),
        source_manifest_sha256: fixture.source.source_manifest_sha256,
      };
      if (admitted !== null) {
        header.schema_version = "fluctara.ambient-chunk.v2";
        // A later chunk disagrees, which is the case a bed must stop for rather
        // than pick a number from. The first two are asked for at once and may be
        // taken in either order; the third is asked for once one of them is in.
        header.admitted_bed_gain_db =
          options.steady || place < 3 ? admitted : admitted - 6;
      }
      const encoded = new TextEncoder().encode(JSON.stringify(header));
      const packet = new Uint8Array(4 + encoded.length + payload.length);
      new DataView(packet.buffer).setUint32(0, encoded.length, true);
      packet.set(encoded, 4);
      packet.set(payload, 4 + encoded.length);
      settled = true;
      return new Response(packet, { headers: { "Content-Type": "application/octet-stream" } });
    }));
    const controller = new AmbientController(context as unknown as AudioContext,
      node as unknown as AudioWorkletNode, (state) => states.push(state),
      (gainDb) => levels.push(gainDb));
    return { controller, states, levels, bodies,
      release: () => open?.(),
      get settled() { return settled; } };
  }

  /** The bed configuration a plan with one tonal scene would declare. */
  const declared = {
    carrier: {
      loop: false,
      scenes: [{
        duration_ms: 60_000, transition_in_ms: 2_000,
        transition_curve: "raised-cosine" as const,
        body: { type: "binaural" as const, carrier_hz: 200, beat_hz: 10, amplitude: 0.3 },
      }],
    },
    requestedGainDb: -18,
  };

  /** Begin custody near the start of the window, where many chunks still fit. */
  function begin(controller: AmbientController, bed?: typeof declared): void {
    controller.start(fixture.source, 2, 3, { contextFrame: 0, contentFrame: 0 }, bed);
  }

  it("sends a v1 request and adopts no level when no carrier is declared", async () => {
    const h = setup(null);
    begin(h.controller);
    await vi.waitFor(() => expect(h.states.some((s) => s.state === "playing")).toBe(true), { timeout: HANGING_STEP_MS });
    expect(h.bodies[0].schema_version).toBe("fluctara.ambient-chunk-request.v1");
    expect(h.bodies[0].carrier).toBeUndefined();
    expect(h.levels).toEqual([]);
  });

  it("declares the carrier and adopts the level the server granted", async () => {
    const h = setup(-24);
    begin(h.controller, declared);
    await vi.waitFor(() => expect(h.levels.length).toBeGreaterThan(0), { timeout: HANGING_STEP_MS });
    expect(h.bodies[0].schema_version).toBe("fluctara.ambient-chunk-request.v2");
    expect(h.bodies[0].bed_gain_db).toBe(-18);
    expect(h.bodies[0].carrier).toEqual(declared.carrier);
    expect(h.levels[0]).toBe(-24);
  });

  it("plays on when a later chunk names the level already in force", async () => {
    // The agreeing case is the ordinary one and must not be mistaken for the
    // disagreement: one answer adopted, no second ramp, no error.
    const h = setup(-24, { steady: true });
    begin(h.controller, declared);
    // Wait for custody to have taken more than one chunk, not merely to have
    // asked for more than one: the agreement being tested is between answers.
    await vi.waitFor(() => expect(h.levels.length).toBeGreaterThan(0), { timeout: HANGING_STEP_MS });
    await vi.waitFor(() => expect(h.bodies.length).toBeGreaterThan(2), { timeout: HANGING_STEP_MS });
    expect(h.states.some((s) => s.state === "error")).toBe(false);
    expect(h.levels).toEqual([-24]);
  });

  it("takes a declared bed all the way to playing, not merely to a level", async () => {
    // The assertion this suite was missing. A v2 chunk carries two fields no
    // header echoes, and the queue compared every request field against the
    // header — so every v2 chunk was rejected as mismatched and the bed stayed
    // silent while the level was adopted perfectly. Adopting a level is not
    // evidence that any audio was accepted.
    const h = setup(-24, { steady: true });
    begin(h.controller, declared);
    await vi.waitFor(() => expect(h.states.some((s) => s.state === "playing")).toBe(true), { timeout: HANGING_STEP_MS });
    expect(h.levels).toEqual([-24]);
    // Mutation guard: a request-only field the queue does not exclude rejects
    // every chunk. Naming the fields keeps the exclusion honest if v3 adds one.
    expect(REQUEST_ONLY_FIELDS).toEqual(["schema_version", "carrier", "bed_gain_db"]);
    expect(Object.keys(h.bodies[0]).filter((key) => !REQUEST_ONLY_FIELDS.includes(key)).sort())
      .toEqual(["frame_count", "playback_epoch", "request_id", "sample_rate_hz",
        "selection_revision", "source_id", "source_version", "start_frame"]);
  });

  it("drops a chunk that arrives after custody ended", async () => {
    // The response outlives the custody that asked for it. Splitting the level
    // check out of the accept condition made this its own path, and it is the
    // reviewed failure class: an answer to a question nobody is waiting for must
    // reach neither the level policy nor the worklet.
    const h = setup(-24, { hold: true });
    begin(h.controller, declared);
    await vi.waitFor(() => expect(h.bodies.length).toBeGreaterThan(0), { timeout: HANGING_STEP_MS });
    h.controller.stop();
    h.release();
    await vi.waitFor(() => expect(h.settled).toBe(true), { timeout: HANGING_STEP_MS });
    expect(h.levels).toEqual([]);
    expect(h.states.some((s) => s.state === "playing")).toBe(false);
  });

  it("stops rather than play a bed whose level changed mid-custody", async () => {
    const h = setup(-24);
    begin(h.controller, declared);
    await vi.waitFor(() => expect(h.states.some((s) => s.state === "error")).toBe(true), { timeout: HANGING_STEP_MS });
    expect(h.states.at(-1)?.message).toContain("level changed");
    // Adopted once, from the chunk that first carried an answer, and never again.
    expect(h.levels).toEqual([-24]);
  });
});
