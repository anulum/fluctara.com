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
const revalidated = vi.fn(async () => true);
const streamNode = { connect: vi.fn(), disconnect: vi.fn(), port: { onmessage: null } };

vi.mock("./stream", () => ({
  createAmbientStream: vi.fn(async () => streamNode),
}));
vi.mock("./controller", () => ({
  AmbientController: class {
    start = started;
    stop = stopped;
    dispose = disposed;
    revalidateSource = revalidated;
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

function fakeGain() {
  return {
    gain: {
      value: 1,
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    },
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
}

function fakeContext() {
  const gains: ReturnType<typeof fakeGain>[] = [];
  const gain = fakeGain();
  gains.push(gain);
  return {
    gain,
    gains,
    context: {
      currentTime: 4,
      sampleRate: 48_000,
      createGain: () => {
        const next = gains.length === 1 ? gains[0] : fakeGain();
        if (gains.length > 1 || gains[0] !== next) gains.push(next);
        return next;
      },
    } as unknown as AudioContext,
    master: { connect: vi.fn(), disconnect: vi.fn() } as unknown as GainNode,
  };
}

beforeEach(() => {
  started.mockClear();
  stopped.mockClear();
  disposed.mockClear();
  streamNode.connect.mockClear();
  streamNode.disconnect.mockClear();
  revalidated.mockClear();
  revalidated.mockResolvedValue(true);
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


describe("the transport rows the adapter owns", () => {
  it("re-anchors onto a new master at a new content frame", async () => {
    // The seek row: abort and flush the old bed, then anchor a new one on the
    // master the player just built. The previous step left this to a teardown
    // path a seek never reaches, so the bed stayed attached to a discarded
    // master; this is the correction.
    const { context, master } = fakeContext();
    const nextMaster = { connect: vi.fn(), disconnect: vi.fn() } as unknown as GainNode;
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    await adapter.reanchor(nextMaster, { contextFrame: 96_000, contentFrame: 52_800 }, 4, 2);

    expect(stopped).toHaveBeenCalledTimes(1);
    expect(started).toHaveBeenLastCalledWith(source, 4, 2, {
      contextFrame: 96_000,
      contentFrame: 52_800,
    });
    expect(adapter.attached).toBe(true);
  });

  it("does not re-anchor after disposal", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    adapter.dispose();
    await adapter.reanchor(master, { contextFrame: 0, contentFrame: 0 }, 1, 1);
    expect(started).not.toHaveBeenCalled();
  });

  it("ramps to a new attenuation without disturbing custody", async () => {
    const { context, master, gain } = fakeContext();
    const adapter = createBedAdapter(context, config({ gainDb: -30 }), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    adapter.setLevel(-12);
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(10 ** (-12 / 20), 10),
      4.25,
    );
    expect(stopped).not.toHaveBeenCalled();
    expect(adapter.attached).toBe(true);
  });

  it("refuses a level that is not an attenuation", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    expect(() => adapter.setLevel(3)).toThrow(AmbientConfigError);
  });

  it("remembers a level set before it was attached", async () => {
    const { context, master, gain } = fakeContext();
    const adapter = createBedAdapter(context, config({ gainDb: -30 }), () => {});
    adapter.setLevel(-24);
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    expect(gain.gain.value).toBeCloseTo(10 ** (-24 / 20), 10);
  });

  it("revalidates custody before a resume and keeps a fresh bed", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    await expect(adapter.prepareForResume()).resolves.toBe(true);
    expect(adapter.attached).toBe(true);
    expect(stopped).not.toHaveBeenCalled();
  });

  it("drops a bed whose custody no longer holds", async () => {
    // A source withdrawn while paused must not come back on resume.
    const { context, master } = fakeContext();
    revalidated.mockResolvedValue(false);
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    await expect(adapter.prepareForResume()).resolves.toBe(false);
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(adapter.attached).toBe(false);
  });

  it("reports no custody to revalidate when nothing is attached", async () => {
    const { context } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await expect(adapter.prepareForResume()).resolves.toBe(false);
  });
});
