// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests and negative controls for sensory body map state derivation
import { describe, expect, it } from "vitest";
import type { DeviceCatalogEntry, DeviceConnection } from "@/lib/api";
import type { BrowserSensorSession, ProjectedChannelSummary } from "@/lib/sensor-bus";
import {
  ANATOMY_SVG_PATHS,
  FEEDBACK_LOOP_SPECS,
  SENSORY_SITE_SPECS,
} from "@/lib/sensory-body-map-data";
import {
  acceptsPulseFrame,
  deriveSensorySiteStates,
  filterSensorySites,
  honestStatusLabel,
  liveStateLabel,
  type BrowserSensorBusSnapshot,
  type SensoryBodyMapRuntimeInput,
} from "@/lib/sensory-body-map";

function baseInput(
  overrides: Partial<SensoryBodyMapRuntimeInput> = {},
): SensoryBodyMapRuntimeInput {
  return {
    catalog: [],
    catalogState: "loaded",
    connections: {},
    deviceData: null,
    busSnapshot: null,
    audioPlaying: false,
    audioArmed: false,
    ...overrides,
  };
}

function makeSession(
  streamId: string,
  label: string,
  childStreamIds?: string[],
): BrowserSensorSession {
  return {
    pluginId: `test.${streamId}`,
    streamId,
    label,
    childStreamIds,
    disconnect: async () => undefined,
  };
}

function makeProjection(
  tier: ProjectedChannelSummary["tier"],
  quality = 0.92,
): ProjectedChannelSummary {
  return {
    stream_id: "ble.test",
    channel_index: 0,
    channel_id: "ch0",
    measure_id: "cardiac.rr",
    unit_ucum: "ms",
    resolved_mode: "auto",
    tier,
    phase_rad: 1.25,
    amplitude: 0.7,
    omega_rad_s: 6.28,
    quality,
    sigma_tau_s: 0.005,
    delta_phi_rad: 0.03,
    latency_s: 0.01,
  };
}

describe("sensory body map data and pure state derivation", () => {
  it("exposes all 20 anatomical sites, both figure views, and all 5 closed loops", () => {
    expect(SENSORY_SITE_SPECS).toHaveLength(20);
    expect(FEEDBACK_LOOP_SPECS).toHaveLength(5);
    expect(ANATOMY_SVG_PATHS.anterior.guides.length).toBeGreaterThan(0);
    expect(ANATOMY_SVG_PATHS.posterior.guides.length).toBeGreaterThan(0);
    for (const site of SENSORY_SITE_SPECS) {
      for (const view of site.views) {
        expect(site.coords[view]).toBeDefined();
      }
    }
  });

  it("formats non-colour status and live-state labels explicitly using catalogue wording", () => {
    expect(honestStatusLabel("adapter_implemented_unqualified")).toBe(
      "Adapter ready · hardware unverified",
    );
    expect(honestStatusLabel("browser_surface_unqualified")).toBe(
      "Browser surface (static claim · not hardware-qualified)",
    );
    expect(honestStatusLabel("simulated_unqualified")).toBe(
      "Simulated · not hardware-qualified",
    );
    expect(honestStatusLabel("operator_access_required")).toBe("Needs operator access");
    expect(honestStatusLabel("not_integrated")).toBe("Not integrated");
    expect(honestStatusLabel("catalog_unconfirmed")).toBe("Status unknown — no catalogue entry");
    expect(honestStatusLabel("catalog_unconfirmed", "loading")).toBe(
      "Catalogue not loaded — status unknown",
    );
    expect(honestStatusLabel("catalog_unconfirmed", "error")).toBe(
      "Catalogue unavailable — status unknown",
    );
    expect(honestStatusLabel("catalog_unconfirmed", "loaded")).toBe(
      "Status unknown — no catalogue entry",
    );

    expect(liveStateLabel("live")).toBe("Live");
    expect(liveStateLabel("simulated")).toBe("Simulated stream");
    expect(liveStateLabel("refused")).toBe("Refused / quality gated");
    expect(liveStateLabel("idle")).toBe("Idle");
  });

  it("never claims implemented adapters while catalogue is loading, failed, or empty", () => {
    const scenarios: Array<{ label: string; input: SensoryBodyMapRuntimeInput }> = [
      {
        label: "default omitted catalogState (loading)",
        input: {
          catalog: [],
          connections: {},
          deviceData: null,
          busSnapshot: null,
          audioPlaying: false,
          audioArmed: false,
        },
      },
      {
        label: "explicit loading state",
        input: baseInput({ catalog: [], catalogState: "loading" }),
      },
      {
        label: "failed catalogue load",
        input: baseInput({ catalog: [], catalogState: "error" }),
      },
      {
        label: "loaded empty catalogue",
        input: baseInput({ catalog: [], catalogState: "loaded" }),
      },
    ];

    for (const { label, input } of scenarios) {
      const derived = deriveSensorySiteStates(input);
      const claimedAvailable = derived.filter(
        (site) =>
          site.status === "adapter_implemented_unqualified" ||
          site.status === "browser_surface_unqualified" ||
          site.status === "simulated_unqualified" ||
          site.status === "operator_access_required",
      );
      expect(claimedAvailable, label).toHaveLength(0);
      expect(derived.find((s) => s.spec.id === "scalp-eeg")?.status, label).toBe(
        "catalog_unconfirmed",
      );
      expect(derived.find((s) => s.spec.id === "ears-audio")?.status, label).toBe(
        "catalog_unconfirmed",
      );
      expect(derived.find((s) => s.spec.id === "eyes-gaze")?.status, label).toBe("catalog_unconfirmed");
    }
  });

  it.each([
    ["fitbit", "Fitbit", "Google Health"],
    ["oura_ring", "Oura Ring", "Oura"],
    ["whoop_band", "WHOOP Band", "WHOOP"],
    ["withings", "Withings", "Withings"],
  ])("keeps imports idle even with stale %s telemetry", (device_type, display_name, provider) => {
    const imported: DeviceCatalogEntry = {
      device_type, category: "wearable", display_name,
      sample_rate: 0, eeg_channels: [], server_connectable: false,
      integration: "adapter_implemented_unqualified",
      paths: [{
        transport: "cloud_oauth", status: "adapter_implemented_unqualified",
        requirement: `Import saved readings through ${provider} with OAuth consent.`,
      }],
    };
    const garmin: DeviceCatalogEntry = {
      device_type: "garmin", category: "wearable", display_name: "Garmin",
      sample_rate: 0, eeg_channels: [], server_connectable: false, integration: "not_integrated",
    };
    const sites = deriveSensorySiteStates(baseInput({
      catalog: [imported, garmin],
      connections: {
        stale: {
          device_type, category: "wearable", display_name,
          samples_received: 42, last_sample_time: 2, connected_at: 1,
        },
      },
      deviceData: { device_id: "stale", timestamp: 2, hr_rr_ms: 820 },
    }));
    const wrist = sites.find(site => site.spec.id === "wrist-wearables")!;
    expect(wrist.matchedCatalogEntries).toHaveLength(2);
    expect(wrist.matchedCatalogEntries).toEqual(expect.arrayContaining([imported, garmin]));
    expect(wrist.status).toBe("adapter_implemented_unqualified");
    expect(wrist.spec.summary).toContain(provider);
    expect(wrist.spec.plannedDevices.join(" ").toLowerCase()).not.toContain(display_name.split(" ")[0].toLowerCase());
    expect(wrist.liveState).toBe("idle");
    expect(wrist.activeStreamNotes).toEqual([]);
    expect(sites.some(site => site.spec.connectionDeviceTypes.includes(device_type))).toBe(false);
    expect(sites.some(site => site.liveState === "live")).toBe(false);
    expect(filterSensorySites(sites, {
      view: "anterior", direction: "loop", status: "all",
    })).not.toContain(wrist);
  });

  it("requires EEG samples from the selected LSL connection to light the scalp", () => {
    const stream = {
      device_type: "lsl_stream", category: "eeg", display_name: "Lab Streaming Layer (LSL) Stream",
    };
    const scalp = (deviceData: SensoryBodyMapRuntimeInput["deviceData"], simulated = false) =>
      deriveSensorySiteStates(baseInput({
        catalog: [{
          ...stream, sample_rate: 256, eeg_channels: [0],
          integration: "adapter_implemented_unqualified", server_connectable: true,
        }],
        connections: { lab: { ...stream, simulated, samples_received: 1, last_sample_time: 2, connected_at: 1 } },
        deviceData,
      })).find(site => site.spec.id === "scalp-eeg")!;
    const frame = { device_id: "lab", timestamp: 2 };
    const eeg = { ...frame, eeg_channels: [[0], [1]] };
    expect(scalp(eeg)).toMatchObject({
      liveState: "live",
      status: "adapter_implemented_unqualified",
      activeStreamNotes: ["Lab Streaming Layer (LSL) Stream (1 sample, 2 ch)"],
    });
    expect(scalp(eeg, true).liveState).toBe("simulated");
    expect(scalp({ ...eeg, frame: { source: { simulated: true } } }).liveState).toBe("simulated");
    for (const data of [
      null, { ...frame, ecg_channels: [[1]] }, { ...frame, eeg_channels: [[], [NaN]] },
      { ...eeg, device_id: "other" },
    ]) {
      expect(scalp(data)).toMatchObject({ liveState: "idle", activeStreamNotes: [] });
    }
  });

  it("lights only the wrist for a Shimmer3 GSR+ frame with measured conductance", () => {
    const device = {
      device_type: "shimmer3_gsr_plus", category: "biofeedback", display_name: "Shimmer3 GSR+",
    };
    const connection = { ...device, samples_received: 2, last_sample_time: 10, connected_at: 1 };
    const sites = (deviceData: SensoryBodyMapRuntimeInput["deviceData"]) =>
      deriveSensorySiteStates(baseInput({
        catalog: [{
          ...device, sample_rate: 512, eeg_channels: [],
          integration: "adapter_implemented_unqualified", server_connectable: true,
        }],
        connections: { gsr: connection },
        deviceData,
      }));
    const frame = { device_id: "gsr", timestamp: 10, sample_rate: 512, eeg_channels: [] };
    const measured = sites({ ...frame, eda_channels: [[2.25, 2.5]] });
    const live = measured.filter(site => site.liveState === "live");
    expect(live.map(site => site.spec.id)).toEqual(["wrist-autonomic"]);
    expect(live[0]!.status).toBe("adapter_implemented_unqualified");
    expect(live[0]!.activeStreamNotes).toEqual(["Shimmer3 GSR+ (2 samples, 1 ch)"]);

    const mixed = { ...frame, eda_channels: [[0, 2.25]] };
    const replay = { ...mixed, frame: { source: { simulated: true } } };
    expect(sites(mixed).find(site => site.spec.id === "wrist-autonomic")!.liveState).toBe("live");
    expect(sites(replay).find(site => site.spec.id === "wrist-autonomic")!.liveState).toBe("simulated");

    for (const data of [
      { ...frame, eda_channels: [[0, 0]] }, { ...frame, eda_channels: [[-1]] },
      null, frame, { ...frame, accel_channels: [[1]] },
      { ...frame, eda_channels: [[], [NaN, Infinity]] },
      { ...frame, device_id: "other", eda_channels: [[2.25]] },
    ]) {
      const wrist = sites(data).find(site => site.spec.id === "wrist-autonomic")!;
      expect(wrist.liveState).toBe("idle");
      expect(wrist.activeStreamNotes).toEqual([]);
    }
  });

  it("keeps EmotiBit replay idle while allowing independent wrist PPG", () => {
    const device = { device_type: "emotibit", category: "biofeedback", display_name: "EmotiBit" };
    const emotibit: DeviceCatalogEntry = {
      ...device, sample_rate: 25, eeg_channels: [],
      integration: "not_integrated", server_connectable: false,
    };
    const input = baseInput({
      catalog: [emotibit],
      connections: {
        replay: { ...device, samples_received: 50, last_sample_time: 2, connected_at: 0 },
      },
      deviceData: { device_id: "replay", timestamp: 2, eda_channels: [[2.25]] },
    });
    const sites = deriveSensorySiteStates(input);
    const wrist = sites.find(site => site.spec.id === "wrist-autonomic")!;
    expect(wrist.matchedCatalogEntries).toEqual([emotibit]);
    expect(wrist.status).toBe("not_integrated");
    expect(wrist.liveState).toBe("idle");
    expect(wrist.activeStreamNotes).toEqual([]);
    expect(wrist.spec.summary).toContain("Live EmotiBit connections are disabled");
    expect(sites.some(site => site.spec.connectionDeviceTypes.includes("emotibit"))).toBe(false);

    const thermometer: DeviceCatalogEntry = {
      device_type: "generic_ble_thermometer", category: "biofeedback", display_name: "BLE thermometer",
      sample_rate: 1, eeg_channels: [], server_connectable: false,
      integration: "adapter_implemented_unqualified",
    };
    const mixed = { ...input, catalog: [thermometer, emotibit] };
    const idle = deriveSensorySiteStates(mixed).find(site => site.spec.id === "wrist-autonomic")!;
    expect(idle.status).toBe("adapter_implemented_unqualified");
    expect(idle.liveState).toBe("idle");
    expect(idle.activeStreamNotes).toEqual([]);
    const active = deriveSensorySiteStates({
      ...mixed,
      busSnapshot: {
        sessions: [makeSession("ble.polar_verity", "Polar Verity Sense", ["ble.polar_verity.ppg"])],
        projections: { "ble.polar_verity.ppg": [makeProjection("tier2_macro_control")] },
        busError: null,
      },
    }).find(site => site.spec.id === "wrist-autonomic")!;
    expect(active.liveState).toBe("live");
    expect(active.activeStreamNotes).toEqual(["Polar Verity Sense (ble.polar_verity)"]);
  });

  it("reconciles catalogue statuses honestly including operator_access_required and missing integration", () => {
    const catalog: DeviceCatalogEntry[] = [
      {
        device_type: "apollo_neuro",
        category: "haptic",
        display_name: "Apollo",
        sample_rate: 0,
        eeg_channels: [],
        integration: "not_integrated",
        server_connectable: false,
      },
      {
        device_type: "oura_ring",
        category: "wearable",
        display_name: "Oura Ring",
        sample_rate: 0,
        eeg_channels: [],
        integration: "operator_access_required",
        server_connectable: false,
      },
      {
        device_type: "synthetic_eeg",
        category: "eeg",
        display_name: "Synthetic EEG",
        sample_rate: 256,
        eeg_channels: [0, 1, 2, 3],
        integration: "simulated_unqualified",
        server_connectable: true,
      },
      {
        device_type: "muse_2",
        category: "eeg",
        display_name: "Muse 2",
        sample_rate: 256,
        eeg_channels: [1, 2, 3, 4],
      },
    ];
    const derived = deriveSensorySiteStates(baseInput({ catalog, catalogState: "loaded" }));
    const eyesGaze = derived.find((s) => s.spec.id === "eyes-gaze");
    const apollo = derived.find((s) => s.spec.id === "wrist-apollo");
    const wearables = derived.find((s) => s.spec.id === "wrist-wearables");
    const scalp = derived.find((s) => s.spec.id === "scalp-eeg");
    const foreheadPpg = derived.find((s) => s.spec.id === "forehead-ppg");
    const earsAudio = derived.find((s) => s.spec.id === "ears-audio");
    const chestEcg = derived.find((s) => s.spec.id === "chest-ecg");

    expect(eyesGaze?.status).toBe("catalog_unconfirmed");
    expect(eyesGaze?.liveState).toBe("idle");
    expect(apollo?.status).toBe("not_integrated");
    expect(honestStatusLabel(apollo!.status)).toBe("Not integrated");
    expect(wearables?.status).toBe("operator_access_required");
    expect(honestStatusLabel(wearables!.status)).toBe("Needs operator access");
    // Synthetic-only confirmed entry reconciles to simulated_unqualified when no physical adapter integration is confirmed.
    expect(scalp?.status).toBe("simulated_unqualified");
    // Entry without an integration field must remain unconfirmed rather than assuming an adapter.
    expect(foreheadPpg?.status).toBe("catalog_unconfirmed");
    // Server-catalogued site absent from the returned catalogue also stays unconfirmed.
    expect(chestEcg?.status).toBe("catalog_unconfirmed");
    // Non-catalogue browser surface exposes its static browser-surface claim once the catalogue has loaded.
    expect(earsAudio?.status).toBe("browser_surface_unqualified");
  });

  it("reconciles catalogue adapter_implemented_unqualified over simulated and operator-gated entries", () => {
    const catalog: DeviceCatalogEntry[] = [
      {
        device_type: "synthetic_eeg",
        category: "eeg",
        display_name: "Synthetic EEG",
        sample_rate: 256,
        eeg_channels: [0, 1],
        integration: "simulated_unqualified",
      },
      {
        device_type: "muse_2",
        category: "eeg",
        display_name: "Muse 2",
        sample_rate: 256,
        eeg_channels: [1, 2, 3, 4],
        integration: "adapter_implemented_unqualified",
      },
    ];
    const derived = deriveSensorySiteStates(baseInput({ catalog, catalogState: "loaded" }));
    expect(derived.find((s) => s.spec.id === "scalp-eeg")?.status).toBe(
      "adapter_implemented_unqualified",
    );
  });

  it("marks server synthetic connections simulated and physical connections live with channel count", () => {
    const connections: Record<string, DeviceConnection> = {
      sim1: {
        device_type: "synthetic_eeg",
        category: "eeg",
        display_name: "Synthetic EEG",
        samples_received: 120,
        last_sample_time: 10,
        connected_at: 1,
      },
      phys1: {
        device_type: "polar_h10",
        category: "hr",
        display_name: "Polar H10",
        samples_received: 55,
        last_sample_time: 10,
        connected_at: 1,
      },
    };
    const derived = deriveSensorySiteStates(
      baseInput({
        connections,
        deviceData: { device_id: "sim1", timestamp: 10, eeg_channels: [[1.1], [2.2], [3.3], [4.4]] },
      }),
    );
    const scalp = derived.find((s) => s.spec.id === "scalp-eeg")!;
    const chestEcg = derived.find((s) => s.spec.id === "chest-ecg")!;

    expect(scalp.liveState).toBe("simulated");
    expect(scalp.activeStreamNotes).toEqual(["Synthetic EEG (120 samples, 4 ch)"]);
    expect(chestEcg.liveState).toBe("live");
    expect(chestEcg.activeStreamNotes).toEqual(["Polar H10 (55 samples)"]);
  });

  it.each([
    "freeeeg32", "freeeeg128", "ironbci_32",
    "mentalab_explore_4", "mentalab_explore_8", "mentalab_explore_plus_8", "mentalab_explore_plus_32",
  ])(
    "only lights sites with measured rows for %s",
    (device_type) => {
      for (const key of ["catalogueDeviceTypes", "connectionDeviceTypes"] as const) {
        const locations = SENSORY_SITE_SPECS.filter(site => site[key].includes(device_type));
        expect(locations.map(site => site.id)).toEqual(["scalp-eeg", "chest-ecg", "surface-emg"]);
      }
      const conn = {
        device_type, category: "eeg", display_name: device_type, samples_received: 4,
        last_sample_time: 10, connected_at: 1,
      };
      const active = (frame: NonNullable<SensoryBodyMapRuntimeInput["deviceData"]>) =>
        deriveSensorySiteStates(baseInput({ connections: { recorder: conn }, deviceData: frame }))
          .filter(site => site.liveState !== "idle").map(site => [site.spec.id, site.liveState]);
      const base = { device_id: "recorder", timestamp: 10 };
      expect(active({ ...base, eeg_channels: [[0]] })).toEqual([["scalp-eeg", "live"]]);
      const mixed = { ...base, emg_channels: [[1]], ecg_channels: [[2]] };
      expect(active(mixed)).toEqual([["chest-ecg", "live"], ["surface-emg", "live"]]);
      expect(active({ ...mixed, frame: { source: { simulated: true } } })).toEqual([
        ["chest-ecg", "simulated"], ["surface-emg", "simulated"],
      ]);
      expect(active({ ...base, emg_channels: [[], [NaN]] })).toEqual([]);
      // The recorder's location is unknown. Its own movement or heat cannot identify a body site.
      expect(active({ ...base, accel_channels: [[1]], gyro_channels: [[0]], magnetometer_channels: [[2]] })).toEqual([]);
      expect(active({ ...base, device_temperature_channels: [[26]], light_channels: [[120]], battery_channels: [[82]] })).toEqual([]);
      expect(active({ ...base, device_id: "other", emg_channels: [[1]] })).toEqual([]);
    },
  );

  it("leaves a site idle when the device frame has no channel kind for it", () => {
    const usb = {
      device_type: "freeeeg32", category: "eeg", display_name: "FreeEEG32", samples_received: 4,
      last_sample_time: 10, connected_at: 1,
    };
    const input = baseInput({
      connections: { usb },
      deviceData: { device_id: "usb", timestamp: 10, eeg_channels: [[1]], emg_channels: [[1]] },
    });
    const derive = (id: string) => {
      const spec = SENSORY_SITE_SPECS.find((site) => site.id === id)!;
      return deriveSensorySiteStates(input, [{ ...spec, connectionDeviceTypes: ["freeeeg32"] }])[0];
    };
    expect(derive("surface-emg").liveState).toBe("live");
    expect(derive("wrist-autonomic").liveState).toBe("idle");
    expect(derive("wrist-autonomic").activeStreamNotes).toEqual([]);
  });

  it.each(["muse_2", "muse_s", "muse_2016", "muse_2016_bled", "muse_s_bled", "muse_2_bled"])(
    "keeps motion and EEG independent on %s",
    (device_type) => {
      const conn = {
        device_type, category: "eeg", display_name: device_type, samples_received: 18,
        last_sample_time: 10, connected_at: 1,
      };
      const input = baseInput({ connections: { muse: conn } });
      const base = { device_id: "muse", timestamp: 10 };
      for (const [channels, expected] of [
        [{ gyro_channels: [[0]] }, "head-motion"],
        [{ accel_channels: [[1]] }, "head-motion"],
        [{ eeg_channels: [[2]] }, "scalp-eeg"],
      ] satisfies [Partial<NonNullable<SensoryBodyMapRuntimeInput["deviceData"]>>, string][]) {
        const sites = deriveSensorySiteStates({
          ...input, deviceData: { ...base, ...channels },
        });
        expect(sites.filter(s => s.liveState === "live").map(s => s.spec.id)).toEqual([expected]);
      }
    },
  );

  it("clears browser sites on transport loss and restores only measured channels", () => {
    const sessions = [
      makeSession("ble.polar_pmd", "Polar H10", ["ecg", "rr", "edr", "acc"].map(id => `ble.polar_pmd.${id}`)),
      makeSession("ble.muse", "Muse S", ["ble.muse.eeg.tp9", "ble.muse.gyro"]),
      makeSession("ble.polar_verity", "Verity", ["ble.polar_verity.ppg", "ble.polar_verity.ppi", "ble.polar_verity.acc"]),
      makeSession("serial.biosignal", "Respiration belt"),
    ];
    const sites = (projections: BrowserSensorBusSnapshot["projections"]) =>
      deriveSensorySiteStates(baseInput({ busSnapshot: { sessions, projections, busError: null } }))
        .filter(site => site.liveState !== "idle" || site.activeStreamNotes.length)
        .map(site => [site.spec.id, site.liveState]);
    const active = [makeProjection("tier2_macro_control")];
    expect(sites({})).toEqual([]);
    expect(sites({ "ble.polar_pmd.rr": active })).toEqual([["chest-ecg", "live"]]);
    expect(sites({ "ble.polar_pmd.ecg": active, "ble.polar_pmd.acc": [makeProjection("inactive")] }))
      .toEqual([["chest-ecg", "live"], ["chest-motion", "refused"]]);
    expect(sites({ "ble.polar_pmd.acc": active })).toEqual([["chest-motion", "live"]]);
    expect(sites({ "ble.polar_pmd.rr": [], "ble.muse.eeg.tp9": [] })).toEqual([]);
    expect(sites({ "ble.muse.gyro": active })).toEqual([["head-motion", "live"]]);
    expect(sites({ "ble.polar_verity.ppi": active })).toEqual([["chest-hr", "live"]]);
    expect(sites({ "ble.polar_verity.ppg": active })).toEqual([["wrist-autonomic", "live"]]);
    expect(sites({ "serial.biosignal": active })).toEqual([["thorax-breath", "live"]]);
    expect(sites({})).toEqual([]);
  });

  it("keeps Muse browser sites independent when optical input is absent or gated", () => {
    const live = (ids: string[]) => deriveSensorySiteStates(baseInput({
      busSnapshot: {
        sessions: [makeSession("ble.muse", "Muse S", ids)],
        projections: Object.fromEntries(ids.map(id => [
          id, [makeProjection(id === "ble.muse.ppg2" ? "inactive" : "tier2_macro_control")],
        ])),
        busError: null,
      },
    })).filter(site => site.liveState !== "idle").map(site => [site.spec.id, site.liveState]);
    const eeg = "ble.muse.eeg.tp9";
    expect(live([eeg])).toEqual([["scalp-eeg", "live"]]);
    expect(live(["ble.muse.acc"])).toEqual([["head-motion", "live"]]);
    expect(live(["ble.muse.ppg1"])).toEqual([["forehead-ppg", "live"]]);
    expect(live([eeg, "ble.muse.ppg2", "ble.muse.gyro"])).toEqual([
      ["scalp-eeg", "live"], ["forehead-ppg", "refused"], ["head-motion", "live"],
    ]);
  });

  it.each(["enophone", "neuropawn_knight", "neuropawn_knight_imu"])(
    "requires EEG from the connected %s and ignores recorder motion", (device_type) => {
    const headset = {
      device_type, category: "eeg", display_name: device_type,
      samples_received: 18, last_sample_time: 10, connected_at: 1,
    };
    const active = (device_id: string, eeg_channels: number[][]) =>
      deriveSensorySiteStates(baseInput({
        connections: { headset },
        deviceData: { device_id, timestamp: 10, eeg_channels, accel_channels: [[1]] },
      })).filter(site => site.liveState === "live").map(site => site.spec.id);
    expect(active("headset", [[]])).toEqual([]);
    expect(active("other", [[1]])).toEqual([]);
    expect(active("headset", [[1], [2], [3], [4]])).toEqual(["scalp-eeg"]);
  });

  it.each(["brainbit", "brainbit_bled"])("maps %s to scalp EEG only", (device_type) => {
    const sites = deriveSensorySiteStates(baseInput({
      connections: {
        headset: {
          device_type, category: "eeg", display_name: "BrainBit", samples_received: 18,
          last_sample_time: 10, connected_at: 1,
        },
      },
      deviceData: { device_id: "headset", timestamp: 10, eeg_channels: [[1], [2], [3], [4]] },
    }));
    expect(sites.filter((site) => site.liveState === "live").map((site) => site.spec.id)).toEqual(["scalp-eeg"]);
    const scalp = sites.find((site) => site.spec.id === "scalp-eeg")!;
    expect(scalp.spec.catalogueDeviceTypes).toContain(device_type);
    expect(scalp.activeStreamNotes).toEqual(["BrainBit (18 samples, 4 ch)"]);
  });

  it("reflects browser sensor-bus live sessions including Polar Verity Sense PMD, quality-gated projections, and audio output", () => {
    const busSnapshot: BrowserSensorBusSnapshot = {
      sessions: [
        makeSession("ble.muse", "Muse 2", ["ble.muse.eeg", "ble.muse.ppg"]),
        makeSession("ble.polar_verity", "Polar Verity Sense", [
          "ble.polar_verity.ppg",
          "ble.polar_verity.ppi",
          "ble.polar_verity.acc",
        ]),
        makeSession("ble.hr", "Heart strap"),
      ],
      projections: {
        "ble.muse.eeg": [makeProjection("tier1_sub_cycle_phase_lock")],
        "ble.muse.ppg": [makeProjection("tier2_macro_control")],
        "ble.polar_verity.ppg": [makeProjection("tier2_macro_control")],
        "ble.polar_verity.ppi": [makeProjection("tier1_sub_cycle_phase_lock")],
        "ble.hr": [makeProjection("inactive", 0.1)],
      },
      busError: null,
    };

    const playing = deriveSensorySiteStates(
      baseInput({ busSnapshot, audioPlaying: true, audioArmed: true }),
    );
    expect(playing.find((s) => s.spec.id === "scalp-eeg")?.liveState).toBe("live");
    expect(playing.find((s) => s.spec.id === "wrist-autonomic")?.liveState).toBe("live");
    // Polar Verity Sense PPI is live on chest-hr while Heart strap is quality-gated -> live wins with both notes recorded.
    expect(playing.find((s) => s.spec.id === "chest-hr")?.liveState).toBe("live");
    expect(playing.find((s) => s.spec.id === "chest-hr")?.activeStreamNotes).toEqual([
      "Polar Verity Sense (ble.polar_verity)",
      "Heart strap: quality gated",
    ]);
    expect(playing.find((s) => s.spec.id === "ears-audio")?.liveState).toBe("live");
    expect(playing.find((s) => s.spec.id === "ears-audio")?.activeStreamNotes).toEqual([
      "Audio output playing",
    ]);

    const gatedOnly = deriveSensorySiteStates(
      baseInput({
        busSnapshot: {
          sessions: [makeSession("ble.hr", "Heart strap")],
          projections: { "ble.hr": [makeProjection("inactive", 0.1)] },
          busError: null,
        },
      }),
    );
    expect(gatedOnly.find((s) => s.spec.id === "chest-hr")?.liveState).toBe("refused");

    const armedOnly = deriveSensorySiteStates(baseInput({ audioPlaying: false, audioArmed: true }));
    expect(armedOnly.find((s) => s.spec.id === "ears-audio")?.liveState).toBe("idle");
    expect(armedOnly.find((s) => s.spec.id === "ears-audio")?.activeStreamNotes).toEqual([
      "Audio output armed (paused)",
    ]);
  });

  it("clears live state immediately and surfaces refused state after biometric refusal teardown", () => {
    const activeBefore: BrowserSensorBusSnapshot = {
      sessions: [makeSession("ble.polar_pmd", "Polar H10 PMD", ["ble.polar_pmd.ecg"])],
      projections: { "ble.polar_pmd.ecg": [makeProjection("tier1_sub_cycle_phase_lock")] },
      busError: null,
    };
    const before = deriveSensorySiteStates(baseInput({ busSnapshot: activeBefore }));
    expect(before.find((s) => s.spec.id === "chest-ecg")?.liveState).toBe("live");

    const refusedAfter: BrowserSensorBusSnapshot = {
      sessions: [],
      projections: {},
      busError: "Biometric consent is required before streaming sensor frames",
    };
    const after = deriveSensorySiteStates(baseInput({ busSnapshot: refusedAfter }));
    const chestEcgAfter = after.find((s) => s.spec.id === "chest-ecg")!;
    expect(chestEcgAfter.liveState).toBe("refused");
    expect(chestEcgAfter.activeStreamNotes).toContain(
      "Biometric consent is required before streaming sensor frames",
    );
  });

  it("filters sites cleanly by anatomical plane, direction, loop participation, and status", () => {
    const catalog: DeviceCatalogEntry[] = [
      {
        device_type: "oura_ring",
        category: "wearable",
        display_name: "Oura Ring",
        sample_rate: 0,
        eeg_channels: [],
        integration: "operator_access_required",
      },
    ];
    const derived = deriveSensorySiteStates(baseInput({ catalog, catalogState: "loaded" }));

    const posteriorAll = filterSensorySites(derived, {
      view: "posterior",
      direction: "all",
      status: "all",
    });
    expect(posteriorAll.every((s) => s.spec.views.includes("posterior"))).toBe(true);
    expect(posteriorAll.length).toBeGreaterThan(0);

    const anteriorActs = filterSensorySites(derived, {
      view: "anterior",
      direction: "acts",
      status: "all",
    });
    expect(anteriorActs.every((s) => s.spec.direction === "acts")).toBe(true);

    const anteriorLoops = filterSensorySites(derived, {
      view: "anterior",
      direction: "loop",
      status: "all",
    });
    expect(anteriorLoops.map((s) => s.spec.id).sort()).toEqual([
      "chest-ecg",
      "ears-audio",
      "eyes-visual",
      "mouth-nose-breath",
      "scalp-eeg",
      "thorax-breath",
      "torso-tactile",
    ]);

    const operatorGatedOnly = filterSensorySites(derived, {
      view: "anterior",
      direction: "all",
      status: "operator_access_required",
    });
    expect(operatorGatedOnly.map((s) => s.spec.id)).toEqual(["wrist-wearables"]);

    const plannedOnly = filterSensorySites(derived, {
      view: "anterior",
      direction: "all",
      status: "not_integrated",
    });
    expect(plannedOnly.every((s) => s.status === "not_integrated")).toBe(true);
    expect(plannedOnly.some((s) => s.spec.id === "eyes-gaze")).toBe(false);
    expect(plannedOnly.some((s) => s.spec.id === "face-body-expression")).toBe(true);
  });
});

it("keeps catalogue locations separate from confirmed telemetry channels", () => {
  const associations = SENSORY_SITE_SPECS.flatMap(site => site.catalogueDeviceTypes);
  expect(associations).toHaveLength(122);
  expect(new Set(associations).size).toBe(82);
  for (const model of ["neuropawn_knight", "neuropawn_knight_imu"]) {
    expect(SENSORY_SITE_SPECS.filter(site => site.catalogueDeviceTypes.includes(model))
      .map(site => site.id)).toEqual(["scalp-eeg"]);
  }
  const device = { device_type: "movesense_flash", category: "hr", display_name: "Movesense Flash" };
  const sites = deriveSensorySiteStates(baseInput({
    catalog: [{ ...device, sample_rate: 0, eeg_channels: [] }],
    connections: { imu: { ...device, samples_received: 20, last_sample_time: 1, connected_at: 0 } },
  }));
  expect(sites.filter(site => site.matchedCatalogEntries.length).map(site => [
    site.spec.id, site.liveState,
  ])).toEqual([["chest-ecg", "idle"], ["chest-motion", "idle"]]);
  expect(sites.find(site => site.spec.id === "thorax-breath")?.status).toBe("browser_surface_unqualified");
});

it.each([
  ["synchroni_trio", 2, true],
  ["synchroni_octo", 7, true],
  ["ob5000max", 8, false],
  ["synchroni_neo", 8, false],
  ["synchroni_uno", 1, false],
  ["ob3000", 23, true],
] as const)("places %s recordings without treating them as live signals", (type, count, ecg) => {
  const board = { device_type: type, category: "eeg", display_name: type };
  const sites = deriveSensorySiteStates(baseInput({
    catalogState: "loaded",
    catalog: [{
      ...board, sample_rate: type === "ob3000" ? 500 : 250,
      eeg_channels: Array.from({ length: count }, (_, i) => i + 1),
      integration: "not_integrated", server_connectable: false,
    }],
    connections: { rec: { ...board, samples_received: 3, last_sample_time: 10, connected_at: 1 } },
    deviceData: { device_id: "rec", timestamp: 10, eeg_channels: [[1]], ecg_channels: [[2]] },
  }));
  const matched = sites.filter(site => site.matchedCatalogEntries.length);
  expect(matched.map(site => site.spec.id)).toEqual(ecg ? ["scalp-eeg", "chest-ecg"] : ["scalp-eeg"]);
  for (const site of matched) {
    expect(site.status).toBe("not_integrated");
    expect(site.liveState).toBe("idle");
    expect(site.spec.connectionDeviceTypes).not.toContain(type);
  }
});

it("lists PiEEG on the scalp without admitting it as a live source", () => {
  const pieeg = { device_type: "pieeg", category: "eeg", display_name: "PiEEG" };
  const sites = deriveSensorySiteStates(baseInput({
    catalogState: "loaded",
    catalog: [{
      ...pieeg, sample_rate: 250, eeg_channels: [1, 2, 3, 4, 5, 6, 7, 8],
      integration: "not_integrated", server_connectable: false,
    }],
    connections: { pi: { ...pieeg, samples_received: 2, last_sample_time: 10, connected_at: 1 } },
    deviceData: { device_id: "pi", timestamp: 10, eeg_channels: [[1]] },
  }));
  expect(sites.filter(site => site.matchedCatalogEntries.length).map(site => [
    site.spec.id, site.status, site.liveState,
  ])).toEqual([["scalp-eeg", "not_integrated", "idle"]]);
});

it.each([["gforce_pro", "OYMotion gForcePro"], ["gforce_dual", "OYMotion gForceDual"]])(
  "keeps %s planned even when a sample has EMG channels",
  (device_type, display_name) => {
    const board = { device_type, display_name, category: "biofeedback" };
    const sites = deriveSensorySiteStates(baseInput({
      catalogState: "loaded",
      catalog: [{
        ...board, sample_rate: 500, eeg_channels: [],
        integration: "not_integrated", server_connectable: false,
      }],
      connections: { arm: { ...board, samples_received: 1, last_sample_time: 10, connected_at: 1 } },
      deviceData: { device_id: "arm", timestamp: 10, emg_channels: [[1]] },
    }));
    expect(sites.filter(site => site.matchedCatalogEntries.length).map(site => [
      site.spec.id, site.status, site.liveState,
    ])).toEqual([["surface-emg", "not_integrated", "idle"]]);
  },
);


it.each([
  [410, 2000, 0],
  [411, 2000, 8],
  [430, 512, 8],
  [211, 2000, 64],
  [212, 2000, 32],
  [213, 2000, 16],
  [214, 2000, 32],
  [215, 2000, 64],
  [221, 16000, 16],
  [222, 16000, 32],
  [223, 16000, 32],
  [224, 16000, 64],
  [225, 16000, 64],
  [511, 4096, 24],
] as const)("keeps eego EE-%i planned even if samples arrive", (model, sample_rate, count) => {
  const device = {
    device_type: `ant_neuro_ee_${model}`,
    category: model === 410 ? "biofeedback" : "eeg",
    display_name: `ANT Neuro eego EE-${model}`,
  };
  const sites = deriveSensorySiteStates(baseInput({
    catalogState: "loaded",
    catalog: [{
      ...device, sample_rate, eeg_channels: Array.from({ length: count }, (_, i) => i + 1),
      integration: "not_integrated", server_connectable: false,
    }],
    connections: {
      eego: { ...device, samples_received: 2, last_sample_time: 10, connected_at: 1 },
    },
    deviceData: { device_id: "eego", timestamp: 10, eeg_channels: [[1]], emg_channels: [[2]] },
  }));
  expect(sites.filter(site => site.matchedCatalogEntries.length).map(site => [
    site.spec.id, site.status, site.liveState,
  ])).toEqual([["scalp-eeg", "not_integrated", "idle"]]);
  expect(sites.some(site => site.spec.connectionDeviceTypes.includes(device.device_type))).toBe(false);
});

it("takes channel counts and simulation labels only from the reporting EEG connection", () => {
  const headset = {
    device_type: "muse_2", category: "eeg", display_name: "Muse 2",
    samples_received: 1, last_sample_time: 10, connected_at: 2,
  };
  const inlet = { ...headset, device_type: "lsl_stream", display_name: "Lab inlet", samples_received: 3 };
  const scalp = (device_id: string, simulated: boolean, replay = false) => deriveSensorySiteStates(baseInput({
    connections: { headset, inlet: { ...inlet, simulated: replay } },
    deviceData: { device_id, timestamp: 10, eeg_channels: [[1], [2]], frame: { source: { simulated } } },
  })).find(site => site.spec.id === "scalp-eeg")!;
  expect(scalp("headset", true).liveState).toBe("simulated");
  expect(scalp("headset", true)).toMatchObject({
    activeStreamNotes: ["Muse 2 (1 sample, 2 ch)"],
  });
  expect(scalp("headset", false, true)).toMatchObject({
    liveState: "live", activeStreamNotes: ["Muse 2 (1 sample, 2 ch)"],
  });
  expect(scalp("inlet", false, true)).toMatchObject({
    liveState: "simulated", activeStreamNotes: ["Lab inlet (3 samples, 2 ch)"],
  });
  expect(scalp("inlet", false)).toMatchObject({
    liveState: "live", activeStreamNotes: ["Lab inlet (3 samples, 2 ch)"],
  });
  expect(scalp("disconnected", true)).toMatchObject({ liveState: "idle", activeStreamNotes: [] });
});

it("separates motion and EEG on one board and ignores a stale account frame", () => {
  const source: DeviceConnection = {
    device_type: "muse_2", display_name: "Headset", category: "eeg",
    connected_at: 1, last_sample_time: 2, samples_received: 4,
    recent_signals: {
      eeg: { channels: 4, remaining_ms: 20, simulated: true },
      accel: { channels: 3, remaining_ms: 2500, simulated: false },
      gyro: { channels: 3, remaining_ms: 2400, simulated: false },
    },
  };
  const sites = (board: DeviceConnection) => deriveSensorySiteStates(baseInput({
    connections: { board },
    deviceData: { timestamp: 2, device_id: "board", eeg_channels: [[1]] },
  })).filter(site => site.liveState !== "idle")
    .map(site => [site.spec.id, site.liveState, site.activeStreamNotes]);
  expect(sites(source)).toEqual([
    ["scalp-eeg", "simulated", ["Headset (4 samples, 4 ch) · simulated"]],
    ["head-motion", "live", ["Headset (4 samples, 6 ch)"]],
  ]);
  expect(sites({ ...source, recent_signals: {} })).toEqual([]);
  // A summary has no field for optical brain signals, so it cannot mark that site as live.
  expect(sites({ ...source, device_type: "mendi_fnirs" })).toEqual([]);
  expect(sites({ ...source, recent_signals: {
    eeg: { channels: 1, remaining_ms: 0, simulated: false },
  } })).toEqual([]);
});

it("keeps slower LSL EEG visible while faster Muse playback owns the latest frame", () => {
  const common = { category: "eeg", connected_at: 1, last_sample_time: 2 };
  const inlet = {
    ...common, device_type: "lsl_stream", display_name: "Lab", samples_received: 8,
    recent_signals: { eeg: { channels: 2, simulated: false, remaining_ms: 500 } },
  };
  const headset = {
    ...common, device_type: "muse_2", display_name: "Muse", samples_received: 512,
    recent_signals: { eeg: { channels: 4, simulated: true, remaining_ms: 4400 } },
  };
  const scalp = deriveSensorySiteStates(baseInput({
    connections: { inlet, headset },
    deviceData: { device_id: "headset", timestamp: 2, eeg_channels: [[1], [2], [3], [4]],
      frame: { source: { simulated: true } } },
  })).find(site => site.spec.id === "scalp-eeg");
  expect(scalp).toMatchObject({
    liveState: "live",
    activeStreamNotes: ["Lab (8 samples, 2 ch)", "Muse (512 samples, 4 ch) · simulated"],
  });
});

it.each([
  "mentalab_explore_4", "mentalab_explore_8", "mentalab_explore_plus_8", "mentalab_explore_plus_32",
])("keeps independent electrode readings on %s when the recorder moves", (device_type) => {
  const board: DeviceConnection = {
    device_type, display_name: "Explore", category: "eeg",
    connected_at: 1, last_sample_time: 2, samples_received: 4,
    recent_signals: {
      eeg: { channels: 2, remaining_ms: 0, simulated: false },
      ecg: { channels: 1, remaining_ms: 300, simulated: false },
      emg: { channels: 1, remaining_ms: 400, simulated: true },
      accel: { channels: 3, remaining_ms: 1000, simulated: false },
    },
  };
  const states = deriveSensorySiteStates(baseInput({
    connections: { board },
    deviceData: { device_id: "board", timestamp: 2, eeg_channels: [[1], [2]] },
  }));
  expect(states.filter(site => site.liveState !== "idle").map(site => [
    site.spec.id, site.liveState, site.activeStreamNotes,
  ])).toEqual([
    ["chest-ecg", "live", ["Explore (4 samples, 1 ch)"]],
    ["surface-emg", "simulated", ["Explore (4 samples, 1 ch) · simulated"]],
  ]);
});

it.each(["generic_ble_hr", "movesense_hr2", "movesense_flash"])(
  "requires a measured heart signal from the matching %s connection",
  (device_type) => {
    const strap: DeviceConnection = {
      device_type, category: "hr", display_name: "Strap", connected_at: 10,
      samples_received: 0, last_sample_time: null,
    };
    const state = (deviceData: SensoryBodyMapRuntimeInput["deviceData"], connection = strap) =>
      deriveSensorySiteStates(baseInput({ connections: { strap: connection }, deviceData }))
        .find(site => site.spec.id === "chest-hr")!.liveState;
    const sample = { device_id: "strap", timestamp: 11, hr_bpm: 72 };
    expect(state(null)).toBe("idle");
    expect(state({ ...sample, device_id: "other" })).toBe("idle");
    expect(state({ ...sample, hr_bpm: 0, hr_rr_ms: Infinity })).toBe("idle");
    expect(state(sample)).toBe("live");
    expect(state({ device_id: "strap", timestamp: 11, rr_intervals_ms: [833] })).toBe("live");
    expect(state(sample, { ...strap, recent_signals: {} })).toBe("idle");
    const rr = { channels: 1, remaining_ms: 900, simulated: false };
    expect(state(null, { ...strap, recent_signals: { rr } })).toBe("live");
    expect(acceptsPulseFrame(strap)).toBe(true);
    expect(acceptsPulseFrame({ ...strap, recent_signals: {} })).toBe(false);
  },
);

it("waits for a Bluetooth strap reading after the browser connects", () => {
  const sessions = [makeSession("ble.hr", "Heart strap")];
  const state = (readings: ProjectedChannelSummary[]) =>
    deriveSensorySiteStates(baseInput({
      busSnapshot: { sessions, projections: { "ble.hr": readings }, busError: null },
    })).find(site => site.spec.id === "chest-hr")!.liveState;
  expect(state([])).toBe("idle");
  expect(state([makeProjection("tier2_macro_control")])).toBe("live");
  expect(state([makeProjection("inactive")])).toBe("refused");
});

it.each(["openbci_cyton", "openbci_cyton_daisy", "openbci_ganglion", "openbci_ganglion_native"])(
  "marks only the measured inputs of the selected %s board",
  device_type => {
    const board = { device_type, display_name: device_type, category: "eeg" };
    const live = (device_id: string, eeg_channels: number[][], eog_channels: number[][]) =>
      deriveSensorySiteStates(baseInput({
        connections: { board: { ...board, samples_received: 2, last_sample_time: 10, connected_at: 1 } },
        deviceData: { device_id, timestamp: 10, eeg_channels, eog_channels, ecg_channels: [[1]], emg_channels: [[2]] },
      })).filter(site => site.liveState === "live").map(site => site.spec.id).sort();
    expect(live("board", [[0]], [[1]])).toEqual(["chest-ecg", "eyes-gaze", "scalp-eeg", "surface-emg"]);
    expect(live("board", [], [[0]])).toEqual(["chest-ecg", "eyes-gaze", "surface-emg"]);
    expect(live("board", [[]], [[NaN]])).toEqual(["chest-ecg", "surface-emg"]);
    expect(live("other", [[1]], [[1]])).toEqual([]);
  },
);

it.each(["openbci_cyton", "openbci_cyton_daisy", "openbci_ganglion", "openbci_ganglion_native"])(
  "keeps %s eye electrodes independent of expired EEG and unrelated heart frames",
  device_type => {
    const board: DeviceConnection = {
      device_type, display_name: "Electrodes", category: "eeg", connected_at: 1,
      samples_received: 4, last_sample_time: 2,
      recent_signals: {
        eeg: { channels: 2, remaining_ms: 0, simulated: false },
        eog: { channels: 1, remaining_ms: 700, simulated: true },
      },
    };
    const sites = deriveSensorySiteStates(baseInput({
      connections: { board },
      deviceData: { device_id: "strap", timestamp: 2, hr_rr_ms: 810 },
    }));
    expect(sites.filter(site => site.liveState !== "idle").map(site => [site.spec.id, site.liveState]))
      .toEqual([["eyes-gaze", "simulated"]]);
  },
);

it.each([
  "openbci.cyton", "openbci.cyton_daisy", "openbci.cyton.usb", "openbci.cyton_daisy.usb",
  "openbci.ganglion",
])("requires an admitted EEG measurement before showing %s on the scalp", streamId => {
  const sessions = [makeSession(streamId, "OpenBCI")];
  const state = (channels: ProjectedChannelSummary[]) => {
    const sites = deriveSensorySiteStates(baseInput({
      busSnapshot: { sessions, projections: { [streamId]: channels }, busError: null },
    }));
    return sites.filter(site => site.liveState !== "idle").map(site => [site.spec.id, site.liveState]);
  };
  const cardiac = { ...makeProjection("tier2_macro_control"), stream_id: streamId };
  const eeg = { ...cardiac, measure_id: "eeg.cortical", channel_id: "eeg.fp1", unit_ucum: "uV" };
  const gated = { ...eeg, tier: "inactive" as const };
  expect(state([])).toEqual([]);
  expect(state([cardiac])).toEqual([]);
  expect(state([gated, cardiac])).toEqual([["scalp-eeg", "refused"]]);
  expect(state([gated, { ...eeg, channel_index: 1, channel_id: "eeg.fp2" }])).toEqual([["scalp-eeg", "live"]]);
});
