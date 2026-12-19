// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop telemetry contracts

import { afterEach, expect, it, vi } from "vitest";
import {
  CLOSEDLOOP_TELEMETRY_SAB_BYTES,
  createClosedLoopTelemetryReader,
  decodeClosedLoopTelemetry,
} from "../closedloop-worklet-engine";

afterEach(() => vi.unstubAllGlobals());

it("decodes all telemetry combinations and enforces seqlock consistency", () => {
  const empty = decodeClosedLoopTelemetry([]);
  expect(empty.mode).toBe("sws_plas");
  expect(empty.trustState).toBe("hold");
  expect(empty.routingTier).toBe("inactive");
  expect(empty.routeRefusal).toBe("none");
  expect(empty.refusalReason).toBeNull();

  const pacA2dp = decodeClosedLoopTelemetry([
    1, 0, 1, 1, 1.2, 1.5, 0.9, 0.1, 0.8, 145, 2.7, 0, 0.6, 6.0, 512, 4,
  ]);
  expect(pacA2dp.mode).toBe("theta_gamma_pac");
  expect(pacA2dp.trustState).toBe("admit");
  expect(pacA2dp.routingTier).toBe("tier1_sub_cycle_phase_lock");
  expect(pacA2dp.routeRefusal).toBe("bluetooth_a2dp_refused");
  expect(pacA2dp.refusalReason).toMatch(/Bluetooth A2DP/);

  const rsaOffLat = decodeClosedLoopTelemetry([
    2, 2, 2, 2, 0.5, 0.6, 0.4, 0.7, 0.5, 55, 3.1, 2, 0, 0.1, 1024, 8,
  ]);
  expect(rsaOffLat.mode).toBe("rsa_baroreflex");
  expect(rsaOffLat.trustState).toBe("off");
  expect(rsaOffLat.routingTier).toBe("tier2_macro_control");
  expect(rsaOffLat.routeRefusal).toBe("total_latency_exceeded_40ms");
  expect(rsaOffLat.refusalReason).toMatch(/40 ms/);

  const tier2Ref = decodeClosedLoopTelemetry([0, 1, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  expect(tier2Ref.routeRefusal).toBe("tier2_insufficient_for_sub_cycle");
  expect(tier2Ref.refusalReason).toMatch(/30 degrees/);

  const unmeasuredRef = decodeClosedLoopTelemetry([0, 1, 1, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  expect(unmeasuredRef.routeRefusal).toBe("route_latency_unmeasured");
  expect(unmeasuredRef.refusalReason).toMatch(/route_latency_unmeasured/);

  const missingRoleRef = decodeClosedLoopTelemetry([1, 0, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  expect(missingRoleRef.routeRefusal).toBe("missing_oscillator_role");
  expect(missingRoleRef.refusalReason).toMatch(/rhythm node role/);

  expect(() => createClosedLoopTelemetryReader(new SharedArrayBuffer(16))).toThrow(RangeError);
  const preallocReader = createClosedLoopTelemetryReader(
    new SharedArrayBuffer(CLOSEDLOOP_TELEMETRY_SAB_BYTES),
  );
  expect(preallocReader).not.toBeNull();
  const reader = createClosedLoopTelemetryReader()!;
  expect(reader.buffer.byteLength).toBe(CLOSEDLOOP_TELEMETRY_SAB_BYTES);
  expect(reader.read()).toBeNull(); // seq === 0

  const seq = new Int32Array(reader.buffer, 0, 2);
  const data = new Float64Array(reader.buffer, 8, 16);
  Atomics.store(seq, 0, 1); // odd write in progress -> returns null immediately without tight spinning
  const oddSpy = vi.spyOn(
    Atomics as unknown as { load: (ta: Int32Array, index: number) => number },
    "load",
  );
  expect(reader.read()).toBeNull();
  expect(oddSpy).toHaveBeenCalledTimes(1);
  oddSpy.mockRestore();

  data[0] = 1;
  data[1] = 0;
  data[10] = 2.67;
  Atomics.store(seq, 0, 2); // committed even seq
  const snap = reader.read()!;
  expect(snap.mode).toBe("theta_gamma_pac");
  expect(snap.actuationLatencyMs).toBeCloseTo(2.67, 2);

  // Concurrent writer torn seqlock retry exhaustion returns null cleanly
  const loadSpy = vi.spyOn(
    Atomics as unknown as { load: (ta: Int32Array, index: number) => number },
    "load",
  );
  let flip = 2;
  loadSpy.mockImplementation(() => {
    flip += 2;
    return flip;
  });
  expect(reader.read()).toBeNull();
  loadSpy.mockRestore();

  vi.stubGlobal("SharedArrayBuffer", undefined);
  expect(createClosedLoopTelemetryReader()).toBeNull();
  vi.stubGlobal(
    "SharedArrayBuffer",
    function () {
      throw new Error("isolated context required");
    },
  );
  expect(createClosedLoopTelemetryReader()).toBeNull();
});
