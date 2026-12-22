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
import { createAmbientStream } from "./stream";

const started = vi.fn();
const stopped = vi.fn();
const disposed = vi.fn();
const revalidated = vi.fn(async () => true);
const consumption = vi.fn(() => ({
  sourceId: "procedural-gentle-rain", sourceVersion: "1.0.0", sampleRateHz: 48_000 as const,
  startFrame: 0, consumedFrame: 4_800, consumedFrames: 4_800,
  approvedFrames: 86_400_000, remainingApprovedFrames: 86_395_200,
}));
const streamNode = { connect: vi.fn(), disconnect: vi.fn(), port: { onmessage: null } };

vi.mock("./stream", () => ({
  createAmbientStream: vi.fn(async () => streamNode),
}));
/** Callbacks the adapter handed each constructed controller, in order. */
const admittedCallbacks: ((gainDb: number) => void)[] = [];

vi.mock("./controller", () => ({
  AmbientController: class {
    constructor(
      _context: unknown, _node: unknown, _observe: unknown,
      admitted?: (gainDb: number) => void,
    ) {
      if (admitted) admittedCallbacks.push(admitted);
    }
    start = started;
    stop = stopped;
    dispose = disposed;
    revalidateSource = revalidated;
    consumption = consumption;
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
    expect(gain.gain.value).toBeCloseTo(0.1, 7);
    expect(started).toHaveBeenCalledWith(source, 3, 1, {
      contextFrame: 2_400,
      contentFrame: 0,
    }, undefined);
  });

  it("reports the bed's own gain node once it is joined to the master", async () => {
    // The bed's counterpart to onSceneArmed. Evidence has to be captured on the
    // same run as the whole it is compared against, and the reported node is the
    // bed alone, before the master bus.
    const { context, master, gain } = fakeContext();
    const attached: GainNode[] = [];
    const adapter = createBedAdapter(context, config(), () => {}, (node) => attached.push(node));
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    expect(attached).toEqual([gain]);
    // Reported after the master connection, so an observer never sees a node
    // that is not yet carrying the bed.
    expect(gain.connect).toHaveBeenCalledWith(master);
  });

  it("attaches identically when nobody is observing the bed", async () => {
    const { context, master, gain } = fakeContext();
    const adapter = createBedAdapter(context, config({ gainDb: -20 }), () => {});
    await adapter.attach(master, { contextFrame: 2_400, contentFrame: 0 }, 3, 1);
    expect(adapter.attached).toBe(true);
    expect(gain.connect).toHaveBeenCalledWith(master);
    expect(gain.gain.value).toBeCloseTo(0.1, 7);
  });

  it("has no consumption to report until it holds custody", async () => {
    // Evidence about a bed that does not exist would be a fabrication, and a
    // stale number after a stop would be worse than none.
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    expect(adapter.consumption()).toBeNull();
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    expect(adapter.consumption()?.consumedFrames).toBe(4_800);
    adapter.stop();
    expect(adapter.consumption()).toBeNull();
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
    }, undefined);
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
      expect.closeTo(10 ** (-12 / 20), 7),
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
    expect(gain.gain.value).toBeCloseTo(10 ** (-24 / 20), 7);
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


describe("the remaining transport rows", () => {
  it("replaces the source with a ramp and rearms custody", async () => {
    const { context, master, gain } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    const forest = { ...source, source_id: "procedural-forest", kind: "forest" as const };

    await adapter.replaceSource(
      config({ source: forest, gainDb: -24 }),
      master,
      { contextFrame: 48_000, contentFrame: 24_000 },
      0,
      3,
    );

    // Ramped to silence before custody changed, rather than cut.
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 4.25);
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(started).toHaveBeenLastCalledWith(forest, 0, 3, {
      contextFrame: 48_000,
      contentFrame: 24_000,
    }, undefined);
    expect(adapter.sourceId).toBe("procedural-forest");
  });

  it("refuses a replacement configuration it could not honour", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    await expect(
      adapter.replaceSource(config({ gainDb: 12 }), master, {
        contextFrame: 0,
        contentFrame: 0,
      }, 0, 0),
    ).rejects.toThrow(AmbientConfigError);
  });

  it("leaves the bed alone while the route preserves channel identity", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    adapter.routeChanged(true);
    expect(stopped).not.toHaveBeenCalled();
    expect(adapter.attached).toBe(true);
  });

  it("drops the bed rather than let a route remap it silently", async () => {
    // The bed joins at the master, upstream of the route, so a route that sums
    // or swaps channels remaps it too. Without a qualification covering the new
    // route the honest answer is to drop it and say why.
    const observed: string[] = [];
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), (status) =>
      observed.push(`${status.state}:${status.message ?? ""}`),
    );
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    adapter.routeChanged(false);
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(adapter.attached).toBe(false);
    expect(observed.at(-1)).toContain("channel identity");
  });

  it("says nothing about a route when there is no bed to drop", () => {
    const { context } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {
      throw new Error("nothing should be reported");
    });
    expect(() => adapter.routeChanged(false)).not.toThrow();
  });

  it("does not replace a source after disposal", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    adapter.dispose();
    await adapter.replaceSource(
      config({ source: { ...source, source_id: "procedural-forest" } }),
      master,
      { contextFrame: 0, contentFrame: 0 },
      0,
      1,
    );
    expect(adapter.sourceId).toBe("procedural-gentle-rain");
    expect(started).toHaveBeenCalledTimes(1);
  });

  it("replaces a source that was never attached without touching a gain", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    const forest = { ...source, source_id: "procedural-forest" };
    await adapter.replaceSource(
      config({ source: forest }),
      master,
      { contextFrame: 0, contentFrame: 0 },
      0,
      1,
    );
    expect(adapter.sourceId).toBe("procedural-forest");
    expect(started).toHaveBeenCalledTimes(1);
  });

  it("refuses a context at a rate the bed stream cannot serve", async () => {
    // A device change can hand the player a new context at an unsupported rate.
    // Refusing keeps the carrier's own output-change policy in charge.
    const { master } = fakeContext();
    const odd = { currentTime: 0, sampleRate: 96_000, createGain: () => fakeGain() };
    const adapter = createBedAdapter(odd as unknown as AudioContext, config(), () => {});
    await expect(
      adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0),
    ).rejects.toThrow(/Unsupported ambient sample rate/);
    expect(adapter.attached).toBe(false);
  });
});


describe("pending bed lifecycle", () => {
  it.each(["stop", "dispose", "route"] as const)("cancels loading on %s", async (action) => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    const loading = adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    if (action === "route") adapter.routeChanged(false);
    else adapter[action]();
    await loading;
    expect(adapter.attached).toBe(false);
    expect(started).not.toHaveBeenCalled();
    expect(streamNode.disconnect).toHaveBeenCalled();
  });

  it("coalesces concurrent attachment requests", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await Promise.all([
      adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0),
      adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0),
    ]);
    expect(started).toHaveBeenCalledTimes(1);
  });

  it("keeps only the latest seek while loading", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    const loading = adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    const seeking = adapter.reanchor(master, { contextFrame: 48_000, contentFrame: 24_000 }, 1, 2);
    await Promise.all([loading, seeking]);
    expect(started).toHaveBeenCalledTimes(1);
    expect(started).toHaveBeenCalledWith(source, 1, 2, {
      contextFrame: 48_000, contentFrame: 24_000,
    }, undefined);
  });

  it("does not restore custody after stop during resume validation", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    const resuming = adapter.prepareForResume();
    adapter.stop();
    await expect(resuming).resolves.toBe(false);
    expect(adapter.attached).toBe(false);
  });
});


describe("obsolete loads and fade cancellation", () => {
  it("ignores an obsolete load rejection without stopping its replacement", async () => {
    const { context, master } = fakeContext();
    let reject!: (error: Error) => void;
    vi.mocked(createAmbientStream).mockImplementationOnce(() =>
      new Promise((_, fail) => { reject = fail; }));
    const adapter = createBedAdapter(context, config(), () => {});
    const first = adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0)
      .catch(() => adapter.stop());
    await adapter.reanchor(master, { contextFrame: 0, contentFrame: 24_000 }, 1, 1);
    reject(new Error("obsolete load"));
    await first;
    expect(adapter.attached).toBe(true);
    expect(stopped).not.toHaveBeenCalled();
    adapter.dispose();
  });

  it("allows retry after a current worklet load failure", async () => {
    const { context, master } = fakeContext();
    vi.mocked(createAmbientStream).mockRejectedValueOnce(new Error("load failed"));
    const adapter = createBedAdapter(context, config(), () => {});
    await expect(adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0))
      .rejects.toThrow("load failed");
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 0, 0);
    expect(adapter.attached).toBe(true);
    adapter.dispose();
  });

  it.each(["complete", "stop", "level", "replace"] as const)("handles %s during the fade", async (action) => {
    vi.useFakeTimers();
    const { context, master } = fakeContext();
    Object.defineProperty(context, "state", { value: "running" });
    Object.defineProperty(context, "currentTime", { get: () => Date.now() / 1000 });
    const adapter = createBedAdapter(context, config(), () => {});
    const anchor = { contextFrame: 0, contentFrame: 0 };
    try {
      await adapter.attach(master, anchor, 0, 0);
      const replacing = adapter.replaceSource(config({ source: { ...source, source_id: "forest" } }), master, anchor, 0, 1);
      let latest: Promise<void> | undefined;
      if (action === "stop") adapter.stop();
      else if (action === "level") adapter.setLevel(-24);
      else if (action === "replace") latest = adapter.replaceSource(config({ source: { ...source, source_id: "wind" } }), master, anchor, 0, 2);
      await vi.advanceTimersByTimeAsync(300);
      await Promise.all([replacing, latest]);
      expect(adapter.attached).toBe(action !== "stop");
      expect(adapter.sourceId).toBe(action === "complete" ? "forest" : action === "replace" ? "wind" : source.source_id);
    } finally {
      adapter.dispose();
      vi.useRealTimers();
    }
  });
});

describe("the level the server admits", () => {
  /** A carrier of one tonal scene, as the player would declare it. */
  const carrier = {
    loop: false,
    scenes: [{
      duration_ms: 60_000, transition_in_ms: 2_000,
      transition_curve: "raised-cosine" as const,
      body: { type: "binaural" as const, carrier_hz: 200, beat_hz: 10, amplitude: 0.3 },
    }],
  };

  beforeEach(() => { admittedCallbacks.length = 0; });

  it("declares the carrier and the level the plan asked for", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {}, undefined, carrier);
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 3, 1);
    expect(started).toHaveBeenCalledWith(source, 3, 1,
      { contextFrame: 0, contentFrame: 0 }, { carrier, requestedGainDb: -30 });
    adapter.dispose();
  });

  it("declares nothing when the player supplies no carrier", async () => {
    const { context, master } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {});
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 3, 1);
    expect(started).toHaveBeenLastCalledWith(source, 3, 1,
      { contextFrame: 0, contentFrame: 0 }, undefined);
    adapter.dispose();
  });

  it("moves the bed to the admitted level without disturbing custody", async () => {
    const { context, master, gain } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {}, undefined, carrier);
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 3, 1);
    admittedCallbacks[0](-42);
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(
      expect.closeTo(10 ** (-42 / 20), 7), context.currentTime + 0.25);
    // The plan's own level is untouched: a bed clamped under this carrier must
    // ask for its own level again under the next, not inherit the reduction.
    expect(stopped).not.toHaveBeenCalled();
    adapter.dispose();
  });

  it("keeps v2 muted until admission and caps subsequent level increases", async () => {
    const { context, master, gain } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {}, undefined, carrier);
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 3, 1);
    expect(gain.gain.value).toBe(0);
    adapter.setLevel(-12);
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, context.currentTime + 0.25);
    admittedCallbacks[0](-42);
    adapter.setLevel(-6);
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(expect.closeTo(10 ** (-42 / 20), 7), context.currentTime + 0.25);
    adapter.dispose();
  });

  it("ignores an admission that arrives after its custody was replaced", async () => {
    // The peer-reviewed failure class: an answer to a question the live bed did
    // not ask must not move its gain. Routing this through `setLevel` would be
    // worse still — that invalidates fades and would make an attach obsolete on
    // its own answer.
    const { context, master, gain } = fakeContext();
    const adapter = createBedAdapter(context, config(), () => {}, undefined, carrier);
    await adapter.attach(master, { contextFrame: 0, contentFrame: 0 }, 3, 1);
    const obsolete = admittedCallbacks[0];
    await adapter.reanchor(master, { contextFrame: 48_000, contentFrame: 24_000 }, 4, 2);
    vi.mocked(gain.gain.linearRampToValueAtTime).mockClear();
    obsolete(-42);
    expect(gain.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
    adapter.dispose();
  });
});
