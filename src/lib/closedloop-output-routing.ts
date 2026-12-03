// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop audio route presets and pinned output sink choice
import { isConcreteAudioSinkId, type AudioOutputSinkInfo } from "./loopback-calibration";

/** Selectable audio output route preset on `/closedloop`. */
export type ClosedLoopRoutePreset = "wired" | "bluetooth_a2dp" | "high_latency_wired";

/** Route metadata a worklet session receives for one preset and an optional pinned sink. */
export interface ClosedLoopRouteProfile {
  /** Concrete sink the wired route is pinned to, or `null`. */
  readonly sinkId: string | null;
  /** Label of the pinned sink, or the preset's own label. */
  readonly sinkLabel: string;
  /** Transport the preset declares. */
  readonly transportKind: "wired" | "bluetooth_a2dp";
  /** Output latency the preset declares in milliseconds, or `null` to measure it. */
  readonly outputLatencyOverrideMs: number | null;
}

function presetProfile(preset: ClosedLoopRoutePreset): Omit<ClosedLoopRouteProfile, "sinkId"> {
  if (preset === "bluetooth_a2dp") {
    return {
      sinkLabel: "Bluetooth A2DP Wireless Headphones",
      transportKind: "bluetooth_a2dp",
      outputLatencyOverrideMs: 140,
    };
  }
  if (preset === "high_latency_wired") {
    return {
      sinkLabel: "Buffered External Output",
      transportKind: "wired",
      outputLatencyOverrideMs: 65,
    };
  }
  return {
    sinkLabel: "Wired Studio Headphones",
    transportKind: "wired",
    outputLatencyOverrideMs: null,
  };
}

/** Output latency in milliseconds a route preset declares, or `null` when it declares none. */
export function closedLoopRoutePresetLatencyMs(preset: ClosedLoopRoutePreset): number | null {
  return presetProfile(preset).outputLatencyOverrideMs;
}

/**
 * Route metadata for a preset. A concrete sink pins only the wired route, whose label it lends;
 * wireless and buffered presets keep their own latency profile whatever sink is chosen.
 */
export function resolveClosedLoopRouteProfile(
  preset: ClosedLoopRoutePreset,
  sink: AudioOutputSinkInfo | null,
): ClosedLoopRouteProfile {
  const base = presetProfile(preset);
  if (preset === "wired" && sink?.concrete) {
    return { ...base, sinkId: sink.deviceId, sinkLabel: sink.label };
  }
  return { ...base, sinkId: null };
}

/**
 * Choose the pinned sink from a fresh listing: the chosen sink while it is still listed, else
 * the calibrated sink when listed, else the first concrete sink, else none (`""`).
 */
export function chooseClosedLoopOutputSink(
  sinks: readonly AudioOutputSinkInfo[],
  chosenSinkId: string,
  calibratedSinkId: string | null | undefined,
): string {
  const concrete = sinks.filter((s) => s.concrete);
  const listed = (id: string | null | undefined): id is string =>
    typeof id === "string" && id !== "" && concrete.some((s) => s.deviceId === id);
  if (listed(chosenSinkId)) return chosenSinkId;
  if (listed(calibratedSinkId)) return calibratedSinkId;
  return concrete[0]?.deviceId ?? "";
}

/** The sink to choose when a calibration arrives: its concrete sink, only while none is chosen. */
export function sinkChosenOnCalibration(
  chosenSinkId: string,
  calibratedSinkId: string | null | undefined,
): string {
  return chosenSinkId === "" && isConcreteAudioSinkId(calibratedSinkId)
    ? calibratedSinkId
    : chosenSinkId;
}
