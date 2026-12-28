// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Component tests and negative controls for SensoryBodyMap
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeviceCatalogEntry, DeviceConnection } from "@/lib/api";
import { FEEDBACK_LOOP_SPECS, SENSORY_SITE_SPECS, type BodyView } from "@/lib/sensory-body-map-data";
import { SensoryBodyMap } from "./SensoryBodyMap";
import type { BrowserSensorBusSnapshot } from "@/lib/sensory-body-map";

const quietMap = {
  catalog: [],
  connections: {},
  deviceData: null,
  busSnapshot: null,
  audioPlaying: false,
  audioArmed: false,
};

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

function group(name: string | RegExp) {
  return within(screen.getByRole("group", { name }));
}

function checkMarkerSpacing(view: BodyView) {
  const map = screen.getByRole("group", { name: (name) => name.startsWith(`Anatomical ${view} `) });
  const sites = SENSORY_SITE_SPECS.filter((site) => site.views.includes(view));
  const markers = sites.map((spec) => {
    const point = spec.coords[view]!;
    const marker = map.querySelector<SVGGElement>(`[data-site-id="${spec.id}"]`)!;
    const circles = Array.from(marker.querySelectorAll("circle"));
    const radius = Math.max(...circles.map((circle) => {
      expect(Number(circle.getAttribute("cx"))).toBe(point.x);
      expect(Number(circle.getAttribute("cy"))).toBe(point.y);
      const r = Number(circle.getAttribute("r"));
      expect(r).toBeGreaterThan(0);
      return r + Number(circle.getAttribute("stroke-width")) / 2;
    }));
    return { ...point, radius, id: spec.id };
  });
  for (const [i, a] of markers.entries()) {
    for (const b of markers.slice(i + 1)) {
      const gap = Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius;
      expect(gap, `${view}: ${a.id} and ${b.id}`).toBeGreaterThanOrEqual(-1e-6);
    }
  }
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
    const filters = group("Integration status filter");
    const markers = group(/Anatomical anterior/);
    const overlays = group("Feedback loop overlay");
    const adapterFilter = filters.getByRole("button", { name: "Adapter ready · hardware unverified" });
    await user.click(adapterFilter);
    expect(adapterFilter).toHaveAttribute("aria-pressed", "true");
    expect(markers.getByRole("button", {
      name: /Scalp EEG — Measures — Adapter ready · hardware unverified — Simulated stream/,
    })).toHaveAttribute("data-status", "adapter_implemented_unqualified");
    await user.click(filters.getByRole("button", { name: "All statuses" }));

    // Focus a catalogued device from the inspector.
    await user.click(screen.getByRole("button", { name: "Focus muse_2 in catalogue" }));
    expect(onSelectDeviceType).toHaveBeenCalledWith("muse_2");

    // Keyboard navigation on an SVG marker (Enter, Space, and ignored key).
    const eyesGazeMarker = markers.getByRole("button", {
      name: "Eye movement (EOG) — Measures — Status unknown — no catalogue entry — Idle",
    });
    fireEvent.keyDown(eyesGazeMarker, { key: "Escape" });
    fireEvent.keyDown(eyesGazeMarker, { key: "Enter" });
    expect(screen.getByRole("heading", { name: "Eye movement (EOG)" })).toBeInTheDocument();

    const earsMarker = markers.getByRole("button", {
      name: /Dichotic & Binaural Audio — Acts — Browser surface \(static claim · not hardware-qualified\) — Live/,
    });
    fireEvent.keyDown(earsMarker, { key: " " });
    expect(screen.getByRole("heading", { name: "Dichotic & Binaural Audio" })).toBeInTheDocument();

    // Verify operator_access_required has its own status filter and catalogue wording.
    await user.click(filters.getByRole("button", { name: "Needs operator access" }));
    const wearablesMarker = markers.getByRole("button", {
      name: /Wearable Sleep & HRV — Measures — Needs operator access — Idle/,
    });
    expect(wearablesMarker).toHaveAttribute("data-status", "operator_access_required");
    await user.click(filters.getByRole("button", { name: "All statuses" }));

    // Activate a feedback loop overlay and switch to posterior view, then clear overlay.
    await user.click(overlays.getByRole("button", { name: "SWS PLAS (Up-State → Pink Noise)" }));
    expect(screen.getByTestId("active-loop-path")).toBeInTheDocument();
    expect(screen.getByText(/Phase-locked acoustic stimulation detector/)).toBeInTheDocument();

    await user.click(group("Body view").getByRole("button", { name: "posterior" }));
    expect(screen.getByTestId("active-loop-path")).toHaveAttribute(
      "d",
      expect.stringContaining("M140 38"),
    );

    await user.click(overlays.getByRole("button", { name: "No loop overlay" }));
    expect(screen.queryByTestId("active-loop-path")).not.toBeInTheDocument();

    // Filter to a combination with zero visible sites (posterior + simulated_unqualified) to cover empty fallback.
    await user.click(filters.getByRole("button", { name: "Simulated" }));
    expect(
      screen.getByText("No interfaces match the active filter combination."),
    ).toBeInTheDocument();

    // Filter back to all statuses and direction Acts.
    await user.click(filters.getByRole("button", { name: "All statuses" }));
    await user.click(group("Interface direction").getByRole("button", { name: "Acts" }));
    expect(screen.getByText(/Accessible interface inventory/)).toBeInTheDocument();

    // Click an SVG marker directly.
    const handsMarker = group(/Anatomical posterior/).getByRole("button", { name: /Handheld Controller Haptics/ });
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
    expect(diagram).toHaveAttribute("viewBox", "0 12 280 302");
    const [, top, , height] = diagram.getAttribute("viewBox")!.split(" ").map(Number);
    for (const marker of diagram.querySelectorAll("[data-site-id] > circle:first-child")) {
      const y = Number(marker.getAttribute("cy"));
      const r = Number(marker.getAttribute("r"));
      expect(y - r).toBeGreaterThanOrEqual(top);
      expect(y + r).toBeLessThanOrEqual(top + height);
    }
    await user.click(screen.getByRole("button", { name: "Full body" }));
    expect(diagram).toHaveAttribute("viewBox", "0 0 280 520");
    const overlays = group("Feedback loop overlay");
    for (const [name, inputs, outputs] of [
      [/Server Macro/, 1, 1],
      [/SWS PLAS/, 1, 1],
      [/θ–γ PAC/, 1, 1],
      [/0.1 Hz RSA/, 1, 2],
      [/Breath Pacer/, 2, 1],
    ] as const) {
      // Check the first animation in the same turn, before the next automatic phase.
      fireEvent.click(overlays.getByRole("button", { name }));
      const steps = group("Pathway phase");
      expect(diagram.querySelectorAll('[data-direction="measures"]')).toHaveLength(inputs);
      expect(diagram.querySelectorAll('[data-direction="acts"]')).toHaveLength(outputs);
      expect(container.querySelectorAll("animateMotion")).toHaveLength(1);
      await user.click(steps.getByRole("button", { name: "Pause" }));
      expect(container.querySelector("animateMotion")).toBeNull();
      for (const label of ["Measure", "Decide", "Act"]) {
        const button = steps.getByRole("button", { name: label });
        await user.click(button);
        expect(button).toHaveAttribute("aria-pressed", "true");
      }
      fireEvent.click(steps.getByRole("button", { name: "Play" }));
      expect(container.querySelectorAll("animateMotion")).toHaveLength(outputs);
    }
    await user.click(group("Body view").getByRole("button", { name: "posterior" }));
    expect(screen.queryByTestId("active-loop-path")).toBeNull();
    expect(screen.getByText(/Pathway hidden/)).toBeInTheDocument();
  });

  it("keeps a single breath input through phase changes and keyboard selection", async () => {
    const { container } = render(<SensoryBodyMap {...quietMap} />);
    const user = userEvent.setup();
    const markers = group(/Anatomical anterior/);
    fireEvent.click(group("Feedback loop overlay").getByRole("button", { name: /Breath Pacer/ }));
    const steps = group("Pathway phase");
    const button = (name: string) => steps.getByRole("button", { name });
    const choice = screen.getByRole("combobox", { name: "Illustrative measurement input" });
    expect(choice).toHaveValue("thorax-breath");
    expect(screen.getByTestId("active-loop-path").getAttribute("d")).toMatch(/^M140 204 /);
    expect(container.querySelectorAll("animateMotion")).toHaveLength(1);

    fireEvent.change(choice, { target: { value: "mouth-nose-breath" } });
    const path = screen.getByTestId("active-loop-path");
    expect(path.getAttribute("d")).toMatch(/^M140 81 /);
    expect(container.querySelectorAll("animateMotion")).toHaveLength(1);
    expect(container.querySelector("animateMotion")).toHaveAttribute("path", path.getAttribute("d"));
    expect(screen.getByText(/^Acoustic Breath Phase → Slot 3 →/)).toBeVisible();
    await user.click(button("Act"));
    expect(container.querySelector("animateMotion")).toBeNull();
    await user.click(button("Measure"));
    const mouth = markers.getByRole("button", { name: /^Acoustic Breath Phase —/ });
    expect(mouth).toHaveAttribute("aria-pressed", "true");
    await user.click(button("Act"));
    markers.getByRole("button", { name: /^Respiration Belt —/ }).focus();
    await user.keyboard("{Enter}");
    expect(choice).toHaveValue("thorax-breath");
    expect(button("Measure")).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelector("animateMotion")).toBeNull();
    await user.click(mouth);
    expect(choice).toHaveValue("mouth-nose-breath");
    await user.selectOptions(choice, "thorax-breath");
    expect(choice).toHaveValue("thorax-breath");
    expect(mouth).toHaveAttribute("aria-pressed", "false");
    expect(button("Play")).toBeEnabled();
    expect(container.querySelector("animateMotion")).toBeNull();
  });

  it("preserves the chosen input across loops and stops the whole route on a refusal", async () => {
    const { container, rerender } = render(<SensoryBodyMap {...quietMap} />);
    const button = (name: string | RegExp) => screen.getByRole("button", { name });
    const user = userEvent.setup();
    await user.click(button(/^Acoustic Breath Phase —/));
    await user.click(button(/0.1 Hz RSA/));
    expect(screen.queryByLabelText("Illustrative measurement input")).toBeNull();
    await user.click(button(/Breath Pacer/));
    const choice = screen.getByLabelText("Illustrative measurement input");
    expect(choice).toHaveValue("mouth-nose-breath");
    await user.click(button("posterior"));
    expect(choice).toBeDisabled();
    expect(screen.queryByTestId("active-loop-path")).toBeNull();
    await user.click(button("anterior"));
    expect(choice).toHaveValue("mouth-nose-breath");
    rerender(
      <SensoryBodyMap
        {...quietMap}
        busSnapshot={{ sessions: [], projections: {}, busError: "Consent required" }}
      />,
    );
    expect(choice).toBeDisabled();
    expect(button("Act")).toBeDisabled();
    expect(container.querySelector("animateMotion")).toBeNull();
    expect(screen.getByText(/^Acoustic Breath Phase → Slot 3 → Blocked$/)).toBeVisible();
    rerender(<SensoryBodyMap {...quietMap} />);
    expect(choice).toBeEnabled();
    expect(choice).toHaveValue("mouth-nose-breath");
  });

  it("separates marker rings and hit areas without shifting any catalogue anchor", () => {
    render(
      <SensoryBodyMap
        {...quietMap}
        catalog={SAMPLE_CATALOG}
        catalogState="loaded"
        connections={SIM_CONNECTIONS}
        audioPlaying
        audioArmed
      />,
    );
    const overlays = group("Feedback loop overlay");
    const back = group("Body view").getByRole("button", { name: "posterior" });
    checkMarkerSpacing("anterior");
    for (const loop of FEEDBACK_LOOP_SPECS) {
      fireEvent.click(overlays.getByRole("button", { name: loop.label }));
      checkMarkerSpacing("anterior");
      fireEvent.click(back);
      checkMarkerSpacing("posterior");
    }
  });

  it("selects a crowded face marker from the inventory by keyboard without starting a device", async () => {
    const user = userEvent.setup();
    const { container } = render(<SensoryBodyMap {...quietMap} />);
    await user.click(group("Feedback loop overlay").getByRole("button", { name: /Breath Pacer/ }));
    await user.click(screen.getByText(/Accessible interface inventory/));
    const inventory = within(screen.getByRole("table"));
    const mouth = inventory.getByRole("button", { name: "Inspect Acoustic Breath Phase" });
    mouth.focus();
    await user.keyboard("{Enter}");
    expect(mouth).toHaveFocus();
    expect(mouth).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Illustrative measurement input")).toHaveValue("mouth-nose-breath");
    expect(container.querySelector('[data-site-id="mouth-nose-breath"]')).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelector('[data-live-state="live"]')).toBeNull();
    await user.click(inventory.getByRole("button", { name: "Inspect Respiration Belt" }));
    expect(mouth).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("Illustrative measurement input")).toHaveValue("thorax-breath");
  });

  it("follows the catalogue to the belt once and respects the next manual selection", async () => {
    const user = userEvent.setup();
    const props = {
      ...quietMap,
      catalogState: "loaded" as const,
      catalog: [{
        device_type: "spire", display_name: "Spire", category: "biofeedback", sample_rate: 0, eeg_channels: [],
        integration: "not_integrated" as const, server_connectable: false,
      }],
    };
    const { rerender } = render(<SensoryBodyMap {...props} />);
    const overlays = group("Feedback loop overlay");
    const opener = overlays.getByRole("button", { name: /Breath Pacer/ });
    await user.click(opener);
    const inspection = {
      owner: "atlas", deviceType: "spire", siteId: "thorax-breath",
      returnToCard: () => opener.focus(),
    };
    const choice = screen.getByLabelText("Illustrative measurement input");
    await user.selectOptions(choice, "mouth-nose-breath");
    await user.click(group("Body view").getByRole("button", { name: "posterior" }));
    expect(choice).toBeDisabled();
    rerender(<SensoryBodyMap {...props} inspection={inspection} />);
    const panel = screen.getByRole("group", { name: "Explore Spire" });
    expect(panel).toHaveFocus();
    expect(choice).toBeEnabled();
    expect(choice).toHaveValue("thorax-breath");
    expect(overlays.getByRole("button", { name: /Breath Pacer.*This site/ })).toBeVisible();
    await user.selectOptions(choice, "mouth-nose-breath");
    rerender(<SensoryBodyMap {...props} inspection={inspection} audioArmed />);
    expect(choice).toHaveValue("mouth-nose-breath");
    expect(overlays.queryByRole("button", { name: /Breath Pacer.*This site/ })).toBeNull();
    await user.click(within(panel).getByRole("button", { name: "Respiration Belt" }));
    expect(choice).toHaveValue("thorax-breath");
    within(panel).getByRole("button", { name: "Back to device" }).focus();
    await user.keyboard("{Enter}");
    expect(opener).toHaveFocus();
    rerender(<SensoryBodyMap {...props} />);
    expect(panel).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("stops the diagram immediately when a sensor becomes gated", () => {
    stubMatchMedia(false);
    const props = {
      catalog: SAMPLE_CATALOG,
      connections: {},
      deviceData: null,
      audioPlaying: false,
      audioArmed: false,
    };
    const { container, rerender } = render(<SensoryBodyMap {...props} busSnapshot={null} />);
    fireEvent.click(group("Feedback loop overlay").getByRole("button", { name: /SWS PLAS/ }));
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

    fireEvent.click(group("Feedback loop overlay").getByRole("button", { name: /SWS PLAS/ }));
    expect(screen.getByTestId("pulse-ring-scalp-eeg")).toHaveClass("animate-pulse", "stroke-amber-400/70");
    expect(screen.getByTestId("pulse-ring-ears-audio")).toHaveClass("stroke-emerald-400/70");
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
    expect(screen.getByTestId("pulse-ring-scalp-eeg")).toHaveClass("animate-pulse", "stroke-amber-400/70");
    expect(screen.getByTestId("pulse-ring-ears-audio")).toHaveClass("stroke-emerald-400/70");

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
    // An alternate input gets its own full measurement interval, even one tick before a decision.
    fireEvent.click(button(/Breath Pacer/));
    act(() => vi.advanceTimersByTime(1799));
    fireEvent.change(screen.getByLabelText("Illustrative measurement input"), {
      target: { value: "mouth-nose-breath" },
    });
    act(() => vi.advanceTimersByTime(1799));
    expect(button("Measure")).toHaveAttribute("aria-pressed", "true");
    act(() => vi.advanceTimersByTime(1));
    expect(button("Decide")).toHaveAttribute("aria-pressed", "true");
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
