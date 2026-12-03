// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for closed-loop route presets and the pinned output sink choice
import { describe, expect, it } from "vitest";
import {
  chooseClosedLoopOutputSink,
  closedLoopRoutePresetLatencyMs,
  resolveClosedLoopRouteProfile,
  sinkChosenOnCalibration,
} from "./closedloop-output-routing";

const USB = { deviceId: "usb-1", label: "USB DAC", concrete: true };
const HDMI = { deviceId: "hdmi-2", label: "HDMI Monitor", concrete: true };
const DEFAULT_ALIAS = { deviceId: "default", label: "System default", concrete: false };

describe("closed-loop output routing", () => {
  it("declares each preset's latency, and none for the wired default", () => {
    expect(closedLoopRoutePresetLatencyMs("wired")).toBeNull();
    expect(closedLoopRoutePresetLatencyMs("bluetooth_a2dp")).toBe(140);
    expect(closedLoopRoutePresetLatencyMs("high_latency_wired")).toBe(65);
  });

  it("pins a concrete sink on the wired route only, lending it the sink's label", () => {
    expect(resolveClosedLoopRouteProfile("wired", USB)).toEqual({
      sinkId: "usb-1",
      sinkLabel: "USB DAC",
      transportKind: "wired",
      outputLatencyOverrideMs: null,
    });
    expect(resolveClosedLoopRouteProfile("wired", DEFAULT_ALIAS)).toEqual({
      sinkId: null,
      sinkLabel: "Wired Studio Headphones",
      transportKind: "wired",
      outputLatencyOverrideMs: null,
    });
    expect(resolveClosedLoopRouteProfile("wired", null).sinkId).toBeNull();
    expect(resolveClosedLoopRouteProfile("bluetooth_a2dp", USB)).toEqual({
      sinkId: null,
      sinkLabel: "Bluetooth A2DP Wireless Headphones",
      transportKind: "bluetooth_a2dp",
      outputLatencyOverrideMs: 140,
    });
    expect(resolveClosedLoopRouteProfile("high_latency_wired", USB)).toEqual({
      sinkId: null,
      sinkLabel: "Buffered External Output",
      transportKind: "wired",
      outputLatencyOverrideMs: 65,
    });
  });

  it("keeps the chosen sink while listed, then the calibrated one, then the first concrete one", () => {
    const sinks = [DEFAULT_ALIAS, USB, HDMI];
    expect(chooseClosedLoopOutputSink(sinks, "hdmi-2", "usb-1")).toBe("hdmi-2");
    expect(chooseClosedLoopOutputSink(sinks, "unplugged-3", "hdmi-2")).toBe("hdmi-2");
    expect(chooseClosedLoopOutputSink(sinks, "", null)).toBe("usb-1");
    expect(chooseClosedLoopOutputSink([DEFAULT_ALIAS, USB], "hdmi-2", "hdmi-2")).toBe("usb-1");
    // The default alias is listed but never chosen, even when chosen before or calibrated.
    expect(chooseClosedLoopOutputSink([DEFAULT_ALIAS], "default", "default")).toBe("");
    expect(chooseClosedLoopOutputSink([], "usb-1", undefined)).toBe("");
  });

  it("takes a calibrated concrete sink only while none is chosen", () => {
    expect(sinkChosenOnCalibration("", "hdmi-2")).toBe("hdmi-2");
    expect(sinkChosenOnCalibration("usb-1", "hdmi-2")).toBe("usb-1");
    expect(sinkChosenOnCalibration("", "default")).toBe("");
    expect(sinkChosenOnCalibration("", null)).toBe("");
    expect(sinkChosenOnCalibration("", undefined)).toBe("");
  });
});
