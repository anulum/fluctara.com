// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Player-owned ambient bed adapter

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  AmbientConfigError,
  MIN_BED_GAIN_DB,
  PLAN_AMBIENT_VERSION,
  createBedAdapter,
  validateAmbientPlanConfig,
  type AmbientPlanConfigV1,
} from "./bed-adapter";
import type { AmbientSource } from "./contracts";

const started = vi.fn();
const stopped = vi.fn();
const disposed = vi.fn();
const streamNode = { connect: vi.fn(), disconnect: vi.fn(), port: { onmessage: null } };

vi.mock("./stream", () => ({
  createAmbientStream: vi.fn(async () => streamNode),
}));
vi.mock("./controller", () => ({
  AmbientController: class {
    start = started;
    stop = stopped;
    dispose = disposed;
  },
}));

const source: AmbientSource = {
  source_id: "procedural-gentle-rain",
  source_version: "1.0.0",
  kind: "rain",
  seed: "42",
  generator_version: "1.0.0",
  approved_use_window_seconds: 1_800,
  source_manifest_sha256: "a".repeat(64),
};

function config(overrides: Partial<AmbientPlanConfigV1> = {}): AmbientPlanConfigV1 {
  return { version: PLAN_AMBIENT_VERSION, source, gainDb: -30, ...overrides };
}

function fakeContext() {
  const gain = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
  return {
    gain,
    context: { createGain: () => gain, sampleRate: 48_000 } as unknown as AudioContext,
    master: { connect: vi.fn(), disconnect: vi.fn() } as unknown as GainNode,
  };
}

beforeEach(() => {
  started.mockClear();
  stopped.mockClear();
  disposed.mockClear();
  streamNode.connect.mockClear();
  streamNode.disconnect.mockClear();
});

describe("validateAmbientPlanConfig", () => {
  it("accepts an attenuating bed from a complete source", () => {
    expect(() => validateAmbientPlanConfig(config())).not.toThrow();
  });

  it("refuses an unknown version rather than guessing the shape", () => {
    expect(() =>
      validateAmbientPlanConfig(config({ version: "fluctara.plan-ambient.v2" as never })),
    ).toThrow(AmbientConfigError);
  });

  it("refuses a bed louder than the bus it joins", () => {
    // Raising the bed is the one way a bed could take carrier headroom.
    expect(() => validateAmbientPlanConfig(config({ gainDb: 0.1 }))).toThrow(/attenuation/);
    expect(() => validateAmbientPlanConfig(config({ gainDb: MIN_BED_GAIN_DB - 1 }))).toThrow(
      /attenuation/,
    );
    expect(() => validateAmbientPlanConfig(config({ gainDb: Number.NaN }))).toThrow(
      /attenuation/,
    );
  });

  it("refuses a source the catalogue has not completed", () => {
    expect(() =>
      validateAmbientPlanConfig(config({ source: { ...source, source_id: "" } })),
    ).toThrow(/incomplete/);
    expect(() =>
      validateAmbientPlanConfig(
        config({ source: { ...source, approved_use_window_seconds: 0 } }),
      ),
    ).toThrow(/incomplete/);
    expect(() =>
      validateAmbientPlanConfig(config({ source: undefined as never })),
    ).toThrow(/incomplete/);
  });
});

describe("createBedAdapter", () => {
  it("refuses a bad configuration before building any node", () => {
    const { context } = fakeContext();
    expect(() => createBedAdapter(context, config({ gainDb: 6 }), () => {})).toThrow(
      AmbientConfigError,
    );
  });

  it("joins the bed to the master at the configured attenuation", async () => {
    const { context, master, gain } = fakeContext();
    const adapter = createBedAdapter(context, config({ gainDb: -20 }), () => {});
    expect(adapter.attached).toBe(false);
    await adapter.attach(master, { contextFrame: 2_400, contentFrame: 0 }, 3, 1);
    expect(adapter.attached).toBe(true);
    expect(streamNode.connect).toHaveBeenCalledWith(gain);
    expect(gain.connect).toHaveBeenCalledWith(master);
    expect(gain.gain.value).toBeCloseTo(0.1, 10);
    expect(started).toHaveBeenCalledWith(source, 3, 1, {
      contextFrame: 2_400,
      contentFrame: 0,
    });
  });

  it("attaches once, however many times it is asked", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    expect(started).toHaveBeenCalledTimes(1);
  });

  it("builds nothing when it was disposed while the worklet loaded", async () => {
    // The player can stop during an await it deliberately does not hold, and a
    // bed attached to a torn-down graph would keep a node nobody owns.
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    const attaching = adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    adapter.dispose();
    await attaching;
    expect(adapter.attached).toBe(false);
    expect(started).not.toHaveBeenCalled();
    expect(streamNode.disconnect).toHaveBeenCalled();
  });

  it("releases everything it owns on stop and stays stoppable after", async () => {
    const { context, master, gain } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    adapter.stop();
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(streamNode.disconnect).toHaveBeenCalled();
    expect(gain.disconnect).toHaveBeenCalled();
    expect(adapter.attached).toBe(false);
    adapter.stop();
    adapter.dispose();
  });

  it("disposes an attached bed without stopping it twice", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    adapter.dispose();
    expect(stopped).not.toHaveBeenCalled();
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(adapter.attached).toBe(false);
  });
});
