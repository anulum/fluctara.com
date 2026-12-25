// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Component tests and negative controls for SensoryBodyMap
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeviceCatalogEntry, DeviceConnection } from "@/lib/api";
import { SensoryBodyMap } from "./SensoryBodyMap";
import type { BrowserSensorBusSnapshot } from "@/lib/sensory-body-map";

const SAMPLE_CATALOG: DeviceCatalogEntry[] = [
  {
    device_type: "muse_2",
    category: "eeg",
    display_name: "Muse 2",
    sample_rate: 256,
    eeg_channels: [1, 2, 3, 4],
    integration: "adapter_implemented_unqualified",
    server_connectable: true,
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
    device_type: "oura_ring",
    category: "wearable",
    display_name: "Oura Ring",
    sample_rate: 0,
    eeg_channels: [],
    integration: "operator_access_required",
    server_connectable: false,
  },
];

const SIM_CONNECTIONS: Record<string, DeviceConnection> = {
  sim1: {
    device_type: "synthetic_eeg",
    category: "eeg",
    display_name: "Synthetic EEG",
    samples_received: 32,
    last_sample_time: 1,
    connected_at: 1,
  },
};

function stubMatchMedia(initialMatches: boolean) {
  let changeListener: ((ev: MediaQueryListEvent) => void) | null = null;
  const mock = vi.fn().mockImplementation((query: string) => ({
    matches: initialMatches,
    media: query,
    addEventListener: (_type: string, fn: (ev: MediaQueryListEvent) => void) => {
      changeListener = fn;
    },
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal("matchMedia", mock);
  return {
    triggerChange(matches: boolean) {
      changeListener?.({ matches } as MediaQueryListEvent);
    },
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SensoryBodyMap", () => {
  it("renders anterior/posterior views, filters, operator-access status, keyboard selection, loop paths, and catalogue focus", async () => {
    stubMatchMedia(false);
    const onSelectDeviceType = vi.fn();
    const user = userEvent.setup();

    render(
      <SensoryBodyMap
        catalog={SAMPLE_CATALOG}
        catalogState="loaded"
        connections={SIM_CONNECTIONS}
        deviceData={{ device_id: "sim1", timestamp: 1, eeg_channels: [[1], [2], [3], [4]] }}
        busSnapshot={null}
        audioPlaying={true}
        audioArmed={true}
        onSelectDeviceType={onSelectDeviceType}
      />,
    );

    expect(screen.getByRole("region", { name: "Sensory body map" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "3D volume" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(document.querySelector(".volume-scene canvas")).toBeNull();
    expect(screen.getByText(/2 active · 0 gated/)).toBeInTheDocument();
    expect(screen.queryByText(/Device catalogue/)).not.toBeInTheDocument();

    expect(screen.getByRole("region", { name: "Sensory body map" })).toHaveTextContent(
      "Organ motion is illustrative. No physical device has been verified yet.",
    );
    const adapterFilter = screen.getByRole("button", { name: "Adapter ready · hardware unverified" });
    await user.click(adapterFilter);
    expect(adapterFilter).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", {
      name: /Scalp EEG — Measures — Adapter ready · hardware unverified — Simulated stream/,
    })).toHaveAttribute("data-status", "adapter_implemented_unqualified");
    await user.click(screen.getByRole("button", { name: "All statuses" }));

    // Focus a catalogued device from the inspector.
    await user.click(screen.getByRole("button", { name: "Focus muse_2 in catalogue" }));
    expect(onSelectDeviceType).toHaveBeenCalledWith("muse_2");

    // Keyboard navigation on an SVG marker (Enter, Space, and ignored key).
    const eyesGazeMarker = screen.getByRole("button", {
      name: "Eye movement (EOG) — Measures — Status unknown — no catalogue entry — Idle",
    });
    fireEvent.keyDown(eyesGazeMarker, { key: "Escape" });
    fireEvent.keyDown(eyesGazeMarker, { key: "Enter" });
    expect(screen.getByRole("heading", { name: "Eye movement (EOG)" })).toBeInTheDocument();

    const earsMarker = screen.getByRole("button", {
      name: /Dichotic & Binaural Audio — Acts — Browser surface \(static claim · not hardware-qualified\) — Live/,
    });
    fireEvent.keyDown(earsMarker, { key: " " });
    expect(screen.getByRole("heading", { name: "Dichotic & Binaural Audio" })).toBeInTheDocument();

    // Verify operator_access_required has its own status filter and catalogue wording.
    await user.click(screen.getByRole("button", { name: "Needs operator access" }));
    const wearablesMarker = screen.getByRole("button", {
      name: /Wearable Sleep & HRV — Measures — Needs operator access — Idle/,
    });
    expect(wearablesMarker).toHaveAttribute("data-status", "operator_access_required");
    await user.click(screen.getByRole("button", { name: "All statuses" }));

    // Activate a feedback loop overlay and switch to posterior view, then clear overlay.
    await user.click(screen.getByRole("button", { name: "SWS PLAS (Up-State → Pink Noise)" }));
    expect(screen.getByTestId("active-loop-path")).toBeInTheDocument();
    expect(screen.getByText(/Phase-locked acoustic stimulation detector/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "posterior" }));
    expect(screen.getByTestId("active-loop-path")).toHaveAttribute(
      "d",
      expect.stringContaining("M140 38"),
    );

    await user.click(screen.getByRole("button", { name: "No loop overlay" }));
    expect(screen.queryByTestId("active-loop-path")).not.toBeInTheDocument();

    // Filter to a combination with zero visible sites (posterior + simulated_unqualified) to cover empty fallback.
    await user.click(screen.getByRole("button", { name: "Simulated" }));
    expect(
      screen.getByText("No interfaces match the active filter combination."),
    ).toBeInTheDocument();

    // Filter back to all statuses and direction Acts.
    await user.click(screen.getByRole("button", { name: "All statuses" }));
    await user.click(screen.getByRole("button", { name: "Acts" }));
    expect(screen.getByText(/Accessible interface inventory/)).toBeInTheDocument();

    // Click an SVG marker directly.
    const handsMarker = screen.getByRole("button", { name: /Handheld Controller Haptics/ });
    await user.click(handsMarker);
    expect(
      screen.getByRole("heading", { name: "Handheld Controller Haptics" }),
    ).toBeInTheDocument();
  });

  it("walks every route, preserves manual steps and removes paths when an endpoint disappears", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    const { container } = render(
      <SensoryBodyMap
        catalog={SAMPLE_CATALOG}
        catalogState="loaded"
        connections={{}}
        deviceData={null}
        busSnapshot={null}
        audioPlaying={false}
        audioArmed={false}
      />,
    );
    const diagram = screen.getByRole("group", { name: /Anatomical anterior/ });
    const anatomy = screen.getByRole("button", { name: "Anatomy" });
    await user.click(anatomy);
    expect(anatomy).toHaveAttribute("aria-pressed", "false");
    await user.click(anatomy);
    expect(anatomy).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Upper body" }));
    expect(diagram).toHaveAttribute("viewBox", "0 12 280 294");
    await user.click(screen.getByRole("button", { name: "Full body" }));
    expect(diagram).toHaveAttribute("viewBox", "0 0 280 520");
    for (const [name, inputs, outputs] of [
      [/Server Macro/, 1, 1],
      [/SWS PLAS/, 1, 1],
      [/θ–γ PAC/, 1, 1],
      [/0.1 Hz RSA/, 1, 2],
      [/Breath Pacer/, 2, 1],
    ] as const) {
      await user.click(screen.getByRole("button", { name }));
      expect(diagram.querySelectorAll('[data-direction="measures"]')).toHaveLength(inputs);
      expect(diagram.querySelectorAll('[data-direction="acts"]')).toHaveLength(outputs);
      expect(container.querySelectorAll("animateMotion")).toHaveLength(inputs);
      await user.click(screen.getByRole("button", { name: "Pause" }));
      expect(container.querySelector("animateMotion")).toBeNull();
      for (const label of ["Measure", "Decide", "Act"]) {
        const button = screen.getByRole("button", { name: label });
        await user.click(button);
        expect(button).toHaveAttribute("aria-pressed", "true");
      }
      await user.click(screen.getByRole("button", { name: "Play" }));
      expect(container.querySelectorAll("animateMotion")).toHaveLength(outputs);
    }
    await user.click(screen.getByRole("button", { name: "posterior" }));
    expect(screen.queryByTestId("active-loop-path")).toBeNull();
    expect(screen.getByText(/Pathway hidden/)).toBeInTheDocument();
  });

  it("stops the diagram immediately when a sensor becomes gated", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    const props = {
      catalog: SAMPLE_CATALOG,
      connections: {},
      deviceData: null,
      audioPlaying: false,
      audioArmed: false,
    };
    const { container, rerender } = render(<SensoryBodyMap {...props} busSnapshot={null} />);
    await user.click(screen.getByRole("button", { name: /SWS PLAS/ }));
    expect(container.querySelector("animateMotion")).toBeInTheDocument();
    rerender(
      <SensoryBodyMap
        {...props}
        busSnapshot={{ sessions: [], projections: {}, busError: "Consent required" }}
      />,
    );
    expect(screen.getByText(/Gated interface/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Act" })).toBeDisabled();
    expect(container.querySelector("animateMotion")).toBeNull();
  });

  it("removes all pulse animations under OS prefers-reduced-motion and manual Pause motion", async () => {
    const media = stubMatchMedia(false);
    const user = userEvent.setup();

    render(
      <SensoryBodyMap
        catalog={SAMPLE_CATALOG}
        catalogState="loaded"
        connections={SIM_CONNECTIONS}
        deviceData={null}
        busSnapshot={null}
        audioPlaying={true}
        audioArmed={true}
      />,
    );

    await user.click(screen.getByRole("button", { name: "SWS PLAS (Up-State → Pink Noise)" }));
    expect(screen.getByTestId("pulse-ring-scalp-eeg").getAttribute("class")).toContain(
      "animate-pulse",
    );
    expect(screen.getByTestId("active-loop-path").getAttribute("class")).toContain("animate-pulse");

    // Manual Pause motion immediately strips animate-pulse.
    await user.click(screen.getByRole("button", { name: "Pause motion" }));
    expect(screen.getByTestId("pulse-ring-scalp-eeg").getAttribute("class")).not.toContain(
      "animate-pulse",
    );
    expect(screen.getByTestId("active-loop-path").getAttribute("class")).not.toContain(
      "animate-pulse",
    );

    // Unpause, then verify OS prefers-reduced-motion: reduce change strips animate-pulse.
    await user.click(screen.getByRole("button", { name: "Motion paused" }));
    expect(screen.getByTestId("pulse-ring-scalp-eeg").getAttribute("class")).toContain(
      "animate-pulse",
    );

    act(() => {
      media.triggerChange(true);
    });
    expect(screen.getByTestId("pulse-ring-scalp-eeg").getAttribute("class")).not.toContain(
      "animate-pulse",
    );
    expect(screen.getByTestId("active-loop-path").getAttribute("class")).not.toContain(
      "animate-pulse",
    );
  });

  it("renders unconfirmed loading and error banners plus refused marker badges when consent refusal clears sessions", () => {
    // Exercise the guard where window.matchMedia is absent and catalogState defaults to loading.
    vi.stubGlobal("matchMedia", undefined);
    const refusedBus: BrowserSensorBusSnapshot = {
      sessions: [],
      projections: {},
      busError: "Biometric consent is required before streaming sensor frames",
    };

    const { rerender } = render(
      <SensoryBodyMap
        catalog={[]}
        connections={{}}
        deviceData={null}
        busSnapshot={refusedBus}
        audioPlaying={false}
        audioArmed={false}
      />,
    );

    expect(
      screen.getByText(/Device catalogue loading — integration statuses remain unconfirmed/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Sensor bus gated: Biometric consent is required before streaming sensor frames/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/0 active · /)).toBeInTheDocument();
    const loadingScalp = screen.getByRole("button", {
      name: /Scalp EEG — Measures — Catalogue not loaded — status unknown — Refused \/ quality gated/,
    });
    expect(loadingScalp).toHaveAttribute("data-live-state", "refused");
    expect(loadingScalp).toHaveAttribute("data-status", "catalog_unconfirmed");

    rerender(
      <SensoryBodyMap
        catalog={[]}
        catalogState="error"
        connections={{}}
        deviceData={null}
        busSnapshot={refusedBus}
        audioPlaying={false}
        audioArmed={false}
      />,
    );
    expect(
      screen.getByText(/Device catalogue unavailable — integration statuses remain unconfirmed/),
    ).toBeInTheDocument();
    const errorScalp = screen.getByRole("button", {
      name: /Scalp EEG — Measures — Catalogue unavailable — status unknown — Refused \/ quality gated/,
    });
    expect(errorScalp).toHaveAttribute("data-status", "catalog_unconfirmed");
  });
});

it("freezes automatic phase changes in hidden tabs and stops after clearing a route", () => {
  stubMatchMedia(false);
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, "hidden", "get");
  try {
    render(
      <SensoryBodyMap
        catalog={SAMPLE_CATALOG}
        connections={{}}
        deviceData={null}
        busSnapshot={null}
        audioPlaying={false}
        audioArmed={false}
      />,
    );
    const button = (name: string | RegExp) => screen.getByRole("button", { name });
    fireEvent.click(button(/0.1 Hz RSA/));
    hidden.mockReturnValue(true);
    act(() => vi.advanceTimersByTime(3600));
    expect(button("Measure")).toHaveAttribute("aria-pressed", "true");
    hidden.mockReturnValue(false);
    for (const phase of ["Decide", "Act", "Measure"]) {
      act(() => vi.advanceTimersByTime(1800));
      expect(button(phase)).toHaveAttribute("aria-pressed", "true");
    }
    fireEvent.click(button("Measures"));
    expect(button("Act")).toBeDisabled();
    fireEvent.click(button("No loop overlay"));
    expect(screen.queryByRole("button", { name: "Act" })).toBeNull();
    fireEvent.click(button("Loops"));
    fireEvent.click(button("Needs operator access"));
    expect(screen.getByRole("group", { name: /showing 0 interfaces/ })).toBeVisible();
  } finally {
    hidden.mockRestore();
    vi.useRealTimers();
  }
});
