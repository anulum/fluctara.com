// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser output transitions through the closed-loop session

import { makeFakeContext, makeFakeWorkletCtor, realWasmModule } from "../../tests/closedloop-worklet-harness";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startClosedLoopWorkletSession } from "./closedloop-worklet-engine";
import { HANGING_STEP_MS } from "../../config/test/limits";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("live output evidence", () => {
  it("revokes automatic transport changes before publishing current sink evidence", async () => {
    const harness = makeFakeWorkletCtor();
    const events = new EventTarget();
    const devices = new EventTarget();
    let sinkId = "usb";
    const outputs = [
      { deviceId: "bt", label: "Bluetooth A2DP Headphones", kind: "audiooutput" },
      { deviceId: "usb", label: "USB DAC", kind: "audiooutput" },
      { deviceId: "default", label: "System default", kind: "audiooutput" },
    ];
    vi.stubGlobal("navigator", { mediaDevices: Object.assign(devices, { enumerateDevices: async () => outputs }) });
    const reasons: (string | null)[] = [];
    const session = await startClosedLoopWorkletSession({
      context: {
        ...makeFakeContext(),
        get sinkId() { return sinkId; },
        addEventListener: events.addEventListener.bind(events),
        removeEventListener: events.removeEventListener.bind(events),
      },
      WorkletNodeCtor: harness.Ctor,
      wasmModule: realWasmModule,
      sinkLabel: "USB DAC",
      transportKind: "wired",
      calibratedLoopbackMs: 16,
      onRouteAssessmentChange: (route) => reasons.push(route.refusalReason),
    });
    try {
      expect(session.routeAssessment().tier1Admissible).toBe(true);
      const initialRoute = session.routeAssessment();
      devices.dispatchEvent(new Event("devicechange"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(session.routeAssessment()).toBe(initialRoute);
      expect(reasons).toEqual([]);
      sinkId = "bt";
      events.dispatchEvent(new Event("sinkchange"));
      expect(session.routeAssessment().routeRefusal).toBe("route_latency_unmeasured");
      expect(harness.sentMessages.at(-1)).toMatchObject({ type: "route", latencyMeasured: false });
      await vi.waitFor(() => expect(session.routeAssessment().routeRefusal).toBe("bluetooth_a2dp_refused"), { timeout: HANGING_STEP_MS });
      expect(reasons.at(-1)).toContain("Bluetooth A2DP");
      expect(harness.sentMessages.at(-1)).toMatchObject({ type: "route", isBluetoothA2dp: true });
      expect(session.updateRouteProfile({ outputLatencyOverrideMs: 90, transportKind: "bluetooth_a2dp" })
        .routeRefusal).toBe("bluetooth_a2dp_refused");
      sinkId = "usb";
      events.dispatchEvent(new Event("sinkchange"));
      expect(session.routeAssessment()).toMatchObject({
        isBluetoothA2dp: false, tier1Admissible: false, routeRefusal: "route_latency_unmeasured",
      });
      expect(reasons.at(-1)).toContain("route_latency_unmeasured");
      expect(session.updateRouteProfile({ sinkId, sinkLabel: "USB DAC", transportKind: "wired",
        calibratedLoopbackMs: 19 })).toMatchObject({ tier1Admissible: true, outputLatencyMs: 19 });
      expect(reasons.at(-1)).toBeNull();
      sinkId = "default";
      // Readback may change before the event. An old unaddressed update cannot re-admit it.
      expect(session.updateRouteProfile({ calibratedLoopbackMs: 16, transportKind: "wired" })
        .tier1Admissible).toBe(false);
      events.dispatchEvent(new Event("sinkchange"));
      expect(session.routeAssessment().tier1Admissible).toBe(false);
      outputs[2].label = "Bluetooth A2DP Headphones";
      await vi.waitFor(() => expect(session.routeAssessment().routeRefusal).toBe("bluetooth_a2dp_refused"), { timeout: HANGING_STEP_MS });
      session.updateRouteProfile({ sinkLabel: "Wireless", transportKind: "bluetooth_a2dp" });
      devices.dispatchEvent(new Event("devicechange"));
      expect(session.routeAssessment().routeRefusal).toBe("route_latency_unmeasured");
      expect(harness.sentMessages.at(-1)).toMatchObject({
        type: "route", latencyMeasured: false, isBluetoothA2dp: false,
      });
    } finally {
      await session.dispose();
    }
  });

  it.each(["event", "readback", "default"] as const)(
    "revokes the initial calibration during resume (%s)",
    async (change) => {
      const harness = makeFakeWorkletCtor();
      const events = new EventTarget();
      let sinkId = change === "default" ? "" : "usb";
      const session = await startClosedLoopWorkletSession({
        context: {
          ...makeFakeContext({ state: "suspended" }),
          get sinkId() { return sinkId; },
          addEventListener: events.addEventListener.bind(events),
          removeEventListener: events.removeEventListener.bind(events),
          async resume() {
            if (change !== "default") sinkId = "other";
            if (change !== "readback") events.dispatchEvent(new Event("sinkchange"));
          },
        },
        WorkletNodeCtor: harness.Ctor,
        wasmModule: realWasmModule,
        transportKind: "wired",
        calibratedLoopbackMs: 17,
      });
      try {
        expect(session.routeAssessment().tier1Admissible).toBe(false);
        expect(harness.sentMessages.at(-1)).toMatchObject({ type: "route", latencyMeasured: false });
      } finally {
        await session.dispose();
      }
    },
  );

  it("rejects a default profile while the browser still reports a concrete output", async () => {
    const harness = makeFakeWorkletCtor();
    const session = await startClosedLoopWorkletSession({
      context: { ...makeFakeContext(), sinkId: "usb" },
      WorkletNodeCtor: harness.Ctor,
      wasmModule: realWasmModule,
      transportKind: "wired",
      calibratedLoopbackMs: 17,
    });
    try {
      expect(session.routeAssessment().tier1Admissible).toBe(true);
      const profile = { sinkId: null, transportKind: "wired" } as const;
      expect(session.updateRouteProfile(profile).tier1Admissible).toBe(false);
      expect(session.updateRouteProfile(profile).tier1Admissible).toBe(false);
      expect(harness.sentMessages.at(-1)).toMatchObject({ type: "route", latencyMeasured: false });
    } finally {
      await session.dispose();
    }
  });

  it("detaches the muted graph and route listeners when resume fails", async () => {
    const context = makeFakeContext({ state: "suspended" });
    const events = new EventTarget();
    const harness = makeFakeWorkletCtor();
    await expect(startClosedLoopWorkletSession({
      context: {
        ...context,
        addEventListener: events.addEventListener.bind(events),
        removeEventListener: events.removeEventListener.bind(events),
        async resume() { throw new Error("resume refused"); },
      },
      WorkletNodeCtor: harness.Ctor,
      wasmModule: realWasmModule,
    })).rejects.toThrow("resume refused");
    events.dispatchEvent(new Event("sinkchange"));
    expect(harness.sentMessages).toEqual([]);
    expect(context.events.filter((event) => event.startsWith("disconnect:"))).toHaveLength(5);
    expect(context.closed()).toBe(false);
  });

  it.each(["before", "during", "removed", "default"] as const)(
    "checks sink readback and presence across enumeration (%s)",
    async (change) => {
      const devices = new EventTarget();
      const outputs = [
        { deviceId: "usb", label: "USB DAC", kind: "audiooutput" },
        { deviceId: "bt", label: "Bluetooth A2DP", kind: "audiooutput" },
      ];
      const listing = Promise.withResolvers<typeof outputs>();
      vi.stubGlobal("navigator", {
        mediaDevices: Object.assign(devices, { enumerateDevices: () => listing.promise }),
      });
      let sinkId = change === "default" ? "" : "usb";
      const harness = makeFakeWorkletCtor();
      const profile = { transportKind: "wired", sinkLabel: "USB DAC", calibratedLoopbackMs: 16 } as const;
      const session = await startClosedLoopWorkletSession({
        context: { ...makeFakeContext(), get sinkId() { return sinkId; } },
        WorkletNodeCtor: harness.Ctor,
        wasmModule: realWasmModule,
        ...profile,
      });
      try {
        expect(session.routeAssessment().tier1Admissible).toBe(true);
        if (change === "before" || change === "default") sinkId = "bt";
        devices.dispatchEvent(new Event("devicechange"));
        if (change === "before" || change === "default") expect(session.routeAssessment().tier1Admissible).toBe(false);
        if (change === "during") sinkId = "bt";
        if (change === "removed") session.updateRouteProfile(profile);
        listing.resolve(change === "removed" ? [] : outputs);
        await vi.waitFor(() => expect(session.routeAssessment().routeRefusal).toBe(
          change === "removed" ? "route_latency_unmeasured" : "bluetooth_a2dp_refused",
        ), { timeout: HANGING_STEP_MS });
        expect(harness.sentMessages.at(-1)).toMatchObject({ type: "route", latencyMeasured: false });
      } finally {
        await session.dispose();
      }
    },
  );

  it.each(["concrete", "default"])("drops unpinned evidence during module registration (%s)", async (kind) => {
    let sinkId = kind === "default" ? "" : "usb";
    const devices = new EventTarget();
    vi.stubGlobal("navigator", { mediaDevices: devices });
    const harness = makeFakeWorkletCtor();
    const session = await startClosedLoopWorkletSession({
      context: {
        ...makeFakeContext(),
        get sinkId() { return sinkId; },
        audioWorklet: {
          async addModule() {
            if (kind === "default") devices.dispatchEvent(new Event("devicechange"));
            else sinkId = "bt";
          },
        },
      },
      WorkletNodeCtor: harness.Ctor,
      wasmModule: realWasmModule,
      transportKind: "wired",
      calibratedLoopbackMs: 17,
    });
    try {
      expect(session.routeAssessment().tier1Admissible).toBe(false);
      expect(harness.getLastOptions()?.latencyMeasured).toBe(false);
    } finally {
      await session.dispose();
    }
  });

  it.each(["first", "last"])("discards a superseded output binding when it finishes %s", async (order) => {
    const harness = makeFakeWorkletCtor();
    const first = Promise.withResolvers<void>();
    const second = Promise.withResolvers<void>();
    let sinkId = "old";
    const session = await startClosedLoopWorkletSession({
      context: {
        ...makeFakeContext(),
        get sinkId() { return sinkId; },
        async setSinkId(id) {
          await (id === "bt" ? first : second).promise;
          sinkId = String(id);
        },
      },
      WorkletNodeCtor: harness.Ctor,
      wasmModule: realWasmModule,
      transportKind: "wired", calibratedLoopbackMs: 17,
    });
    try {
      expect(session.updateRouteProfile({ sinkId: "bt", transportKind: "bluetooth_a2dp" })
        .tier1Admissible).toBe(false);
      expect(session.updateRouteProfile({ sinkId: "usb", transportKind: "wired", calibratedLoopbackMs: 27 })
        .tier1Admissible).toBe(false);
      if (order === "first") {
        first.resolve();
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(sinkId).toBe("bt");
        expect(session.routeAssessment().routeRefusal).toBe("route_latency_unmeasured");
      }
      second.resolve();
      await vi.waitFor(() => expect(session.routeAssessment().tier1Admissible).toBe(true), { timeout: HANGING_STEP_MS });
      expect(session.routeAssessment().outputLatencyMs).toBeCloseTo(10.6667, 3);
      expect(session.updateRouteProfile({ calibratedLoopbackMs: 18 }).outputLatencyMs).toBe(18);
      if (order === "first") {
        expect(sinkId).toBe("usb");
        return;
      }
      first.resolve();
      await vi.waitFor(() => expect(session.routeAssessment().tier1Admissible).toBe(false), { timeout: HANGING_STEP_MS });
      expect(session.routeAssessment().routeRefusal).toBe("route_latency_unmeasured");
      expect(harness.sentMessages.at(-1)).toMatchObject({
        type: "route", isBluetoothA2dp: false, latencyMeasured: false,
      });
      expect(session.updateRouteProfile({ sinkId: "bt", transportKind: "bluetooth_a2dp" })
        .routeRefusal).toBe("bluetooth_a2dp_refused");
    } finally {
      await session.dispose();
    }
  });

  it("closes a session-owned context on resume failure even before the first route callback", async () => {
    const context = makeFakeContext({ state: "suspended" });
    context.resume = async () => { throw new Error("device unavailable"); };
    vi.stubGlobal("AudioContext", function () { return context; });
    await expect(startClosedLoopWorkletSession({
      WorkletNodeCtor: makeFakeWorkletCtor().Ctor,
      wasmModule: realWasmModule,
    })).rejects.toThrow("device unavailable");
    expect(context.closed()).toBe(true);
    expect(context.events.filter((event) => event === "close")).toHaveLength(1);
  });

  it("ignores already queued browser events after releasing the output", async () => {
    const queued = new Map<string, () => void>();
    const capture = (type: string, listener: () => void) => { queued.set(type, listener); };
    const enumerateDevices = vi.fn(async () => []);
    vi.stubGlobal("navigator", { mediaDevices: {
      addEventListener: capture, removeEventListener: vi.fn(), enumerateDevices,
    } });
    const harness = makeFakeWorkletCtor();
    let sinkId = "usb";
    const session = await startClosedLoopWorkletSession({
      context: { ...makeFakeContext(), get sinkId() { return sinkId; }, addEventListener: capture },
      WorkletNodeCtor: harness.Ctor,
      wasmModule: realWasmModule,
      transportKind: "wired",
    });
    await session.dispose();
    const count = harness.sentMessages.length;
    const route = session.routeAssessment();
    sinkId = "bt";
    expect([...queued.keys()].sort()).toEqual(["devicechange", "sinkchange"]);
    for (const listener of queued.values()) listener();
    expect(enumerateDevices).not.toHaveBeenCalled();
    expect(session.routeAssessment()).toBe(route);
    expect(harness.sentMessages).toHaveLength(count);
  });

  it("waits for binding confirmation even when sinkchange arrives before setSinkId settles", async () => {
    const events = new EventTarget();
    const ack = Promise.withResolvers<void>();
    const harness = makeFakeWorkletCtor();
    let sinkId = "usb";
    const session = await startClosedLoopWorkletSession({
      context: {
        ...makeFakeContext(),
        get sinkId() { return sinkId; },
        async setSinkId(id) {
          sinkId = String(id);
          events.dispatchEvent(new Event("sinkchange"));
          await ack.promise;
        },
        addEventListener: events.addEventListener.bind(events),
        removeEventListener: events.removeEventListener.bind(events),
      },
      WorkletNodeCtor: harness.Ctor,
      wasmModule: realWasmModule,
      transportKind: "wired",
      calibratedLoopbackMs: 24,
    });
    try {
      sinkId = "unannounced";
      const pending = session.updateRouteProfile({ sinkId: "second-usb", transportKind: "wired" });
      expect(sinkId).toBe("second-usb");
      expect(pending.tier1Admissible).toBe(false);
      expect(harness.sentMessages.at(-1)).toMatchObject({ type: "route", latencyMeasured: false });
      ack.resolve();
      await vi.waitFor(() => expect(session.routeAssessment().tier1Admissible).toBe(true), { timeout: HANGING_STEP_MS });
      expect(session.routeAssessment().outputLatencyMs).toBeCloseTo(10.6667, 3);
    } finally {
      ack.resolve();
      await session.dispose();
    }
  });
});
