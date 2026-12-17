// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Component tests for the 25–80 Hz somatic tactile stem panel

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TactileStemPanel } from "./TactileStemPanel";
import type { AudioGraph } from "@/lib/audio-graph";
import type { SinkCapableAudioContext, TactileStemEnvironment } from "@/lib/tactile-stem";

/** A dose limiter double; the panel only connects its node and stops it. */
async function fakeDoseLimiter() {
  return {
    node: { connect: vi.fn(), disconnect: vi.fn() } as unknown as AudioNode,
    weighting: "iso_2631_wk" as const,
    calibrationMS2PerFs: null,
    setCap: vi.fn(),
    onReport: vi.fn(),
    stop: vi.fn(),
  };
}

function makePanelEnv(options: {
  devices?: { kind: string; deviceId: string; label: string }[];
  enumerateError?: boolean;
  selectResult?: { deviceId: string; label: string } | Error;
  setSinkError?: unknown;
} = {}): {
  env: TactileStemEnvironment;
  setSinkCalls: string[];
  closeCalls: number[];
} {
  const setSinkCalls: string[] = [];
  const closeCalls: number[] = [];
  const devices = options.devices ?? [
    { kind: "audiooutput", deviceId: "default", label: "Headphones" },
    { kind: "audiooutput", deviceId: "shaker-1", label: "SubPac S2" },
    { kind: "audiooutput", deviceId: "shaker-2", label: "Dayton Puck" },
  ];
  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
    cancelAndHoldAtTime: vi.fn(),
  });
  const env: TactileStemEnvironment = {
    supportsSetSinkId: true,
    createDoseLimiter: fakeDoseLimiter,
    mediaDevices: {
      enumerateDevices: options.enumerateError
        ? async () => {
            throw new Error("enumerate denied");
          }
        : async () => devices,
      ...(options.selectResult !== undefined
        ? {
            selectAudioOutput: async () => {
              if (options.selectResult instanceof Error) throw options.selectResult;
              return options.selectResult!;
            },
          }
        : {}),
    },
    createContext: () =>
      ({
        state: "running",
        currentTime: 0,
        destination: { maxChannelCount: 2 },
        setSinkId: async (id: string) => {
          if (options.setSinkError !== undefined) throw options.setSinkError;
          setSinkCalls.push(id);
        },
        resume: async () => {},
        close: async () => {
          closeCalls.push(1);
        },
        createOscillator: () => ({
          type: "sine",
          frequency: makeParam(50),
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        }),
        createGain: () => ({
          gain: makeParam(0),
          connect: vi.fn(),
        }),
        createBiquadFilter: () => ({
          type: "lowpass",
          frequency: makeParam(80),
          Q: makeParam(0.707),
          connect: vi.fn(),
        }),
        createWaveShaper: () => ({
          curve: null,
          oversample: "none",
          connect: vi.fn(),
        }),
      }) as unknown as SinkCapableAudioContext,
  };
  return { env, setSinkCalls, closeCalls };
}

function checkAllFourScreeningBoxes() {
  for (const box of screen.getAllByRole("checkbox")) {
    if (!(box as HTMLInputElement).checked) fireEvent.click(box);
  }
}

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.reduceMotion;
  delete document.documentElement.dataset.tactileOutput;
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => "visible",
  });
});

describe("TactileStemPanel", () => {
  it("renders nothing on SSR or browsers without AudioContext.setSinkId", () => {
    const html = renderToString(
      <TactileStemPanel sessionPlaying={true} rhythm={{ kind: "steady", rhythmHz: 40 }} />,
    );
    expect(html).toBe("");

    const { container } = render(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        environment={{ supportsSetSinkId: false, mediaDevices: { enumerateDevices: async () => [] } }}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("gates start on session playback, secondary sink and all four screening items, updates live, and resets on session end", async () => {
    const { env, setSinkCalls, closeCalls } = makePanelEnv();
    const view = render(
      <TactileStemPanel
        sessionPlaying={false}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        environment={env}
      />,
    );

    await waitFor(() =>
      expect(screen.getByRole("option", { name: "SubPac S2" })).toBeInTheDocument(),
    );
    expect(screen.queryByRole("option", { name: "Headphones" })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Start the listening session first");
    expect(screen.getByRole("button", { name: "Start tactile stem" })).toBeDisabled();

    // Session starts, still disabled until all 4 screening checkboxes are ticked.
    view.rerender(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        environment={env}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Ready (40 Hz direct tactile carrier)");
    expect(screen.getByRole("button", { name: "Start tactile stem" })).toBeDisabled();

    checkAllFourScreeningBoxes();
    const startBtn = screen.getByRole("button", { name: "Start tactile stem" });
    expect(startBtn).toBeEnabled();

    await act(async () => {
      fireEvent.click(startBtn);
    });
    expect(setSinkCalls).toEqual(["shaker-1"]);
    expect(screen.getByRole("status")).toHaveTextContent("Active: 40 Hz direct tactile carrier");

    // Level slider updates running stem; rhythm transitions to no-rhythm, hidden, and reduced-motion mutes.
    fireEvent.change(screen.getByLabelText("Tactile level"), { target: { value: "50" } });
    expect(screen.getByText(/Tactile level 50 %/)).toBeInTheDocument();

    view.rerender(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "steady", rhythmHz: null }}
        environment={env}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Muted while the current scene has no sub-80 Hz rhythm.",
    );

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Muted while the page is hidden.");

    // Reduced motion governs visual motion only; the tactile axis has its own switch.
    await act(async () => {
      document.documentElement.dataset.reduceMotion = "true";
    });
    expect(screen.getByRole("status")).not.toHaveTextContent("reduced-motion");
    await act(async () => {
      document.documentElement.dataset.tactileOutput = "off";
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Muted because tactile output is switched off in your accessibility settings.",
    );
    await act(async () => {
      delete document.documentElement.dataset.reduceMotion;
      delete document.documentElement.dataset.tactileOutput;
    });

    // Unchecking any screening item stops the running stem immediately while keeping remaining boxes.
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect(screen.getByRole("button", { name: "Start tactile stem" })).toBeDisabled();

    // Restart, switch sink (stops active stem), restart, then stop manually.
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));
    });
    fireEvent.change(screen.getByLabelText("Tactile output device"), {
      target: { value: "shaker-2" },
    });
    expect(screen.getByRole("button", { name: "Start tactile stem" })).toBeEnabled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));
    });
    expect(setSinkCalls.at(-1)).toBe("shaker-2");
    fireEvent.click(screen.getByRole("button", { name: "Stop tactile stem" }));
    expect(screen.getByRole("button", { name: "Start tactile stem" })).toBeEnabled();

    // Ending the parent session clears per-session screening checkboxes and stops any running stem.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));
    });
    view.rerender(
      <TactileStemPanel
        sessionPlaying={false}
        rhythm={{ kind: "steady", rhythmHz: null }}
        environment={env}
      />,
    );
    for (const box of screen.getAllByRole("checkbox")) {
      expect(box).not.toBeChecked();
    }
    view.unmount();
    await waitFor(() => expect(closeCalls.length).toBeGreaterThanOrEqual(3));
  });

  it("handles empty sinks, enumeration/selection/routing errors, choose-device prompt and unmount while running", async () => {
    const errEnv = makePanelEnv({
      enumerateError: true,
      selectResult: new Error(""),
    });
    const errView = render(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "steady", rhythmHz: null }}
        environment={errEnv.env}
      />,
    );
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Could not read secondary audio output devices.",
      ),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Current scene has no sub-80 Hz rhythm.");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh devices" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not read secondary audio output devices.",
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Choose output device…" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Audio output selection was cancelled.");
    errView.unmount();

    // Default alias chosen in selectAudioOutput is refused; concrete sink is added and selected.
    let call = 0;
    const promptEnv = makePanelEnv({
      devices: [],
      setSinkError: "hardware busy",
    });
    promptEnv.env.mediaDevices!.selectAudioOutput = async () => {
      call += 1;
      if (call === 1) return { deviceId: "default", label: "Headphones" };
      if (call === 2) throw new Error("User dismissed picker");
      return { deviceId: "shaker-usb", label: "USB Transducer" };
    };
    const promptView = render(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "vagal", mode: "low_frequency" }}
        environment={promptEnv.env}
      />,
    );
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "No secondary audio output detected" })).toBeInTheDocument(),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Choose output device…" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("non-default transducer output");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Choose output device…" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("User dismissed picker");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh devices" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Choose output device…" }));
    });
    // Clicking again when already listed keeps the list deduplicated.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Choose output device…" }));
    });

    checkAllFourScreeningBoxes();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not route tactile output to the selected device.",
    );
    promptView.unmount();

    // Unmounting while actively running stops the controller cleanly.
    const unmountEnv = makePanelEnv();
    const activeView = render(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "vagal", mode: "ssp_inspired" }}
        environment={unmountEnv.env}
      />,
    );
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "SubPac S2" })).toBeInTheDocument(),
    );
    checkAllFourScreeningBoxes();
    // Unchecking and rechecking while stopped, changing sink while stopped, and refreshing while selected sink stays valid.
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    fireEvent.change(screen.getByLabelText("Tactile output device"), {
      target: { value: "shaker-2" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh devices" }));
    });
    expect((screen.getByLabelText("Tactile output device") as HTMLSelectElement).value).toBe(
      "shaker-2",
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));
    });
    activeView.unmount();
    await waitFor(() => expect(unmountEnv.closeCalls).toHaveLength(1));

    // Unmounting before initial enumerateDevices settles ignores late resolve and late reject.
    let resolveLate!: (items: { kind: string; deviceId: string; label: string }[]) => void;
    let rejectLate!: (reason: unknown) => void;
    const pendingResolveEnv = makePanelEnv();
    pendingResolveEnv.env.mediaDevices!.enumerateDevices = () =>
      new Promise((resolve) => {
        resolveLate = resolve;
      });
    const pendingResolveView = render(
      <TactileStemPanel
        sessionPlaying={false}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        environment={pendingResolveEnv.env}
      />,
    );
    pendingResolveView.unmount();
    await act(async () => {
      resolveLate([{ kind: "audiooutput", deviceId: "late-1", label: "Late" }]);
    });

    const pendingRejectEnv = makePanelEnv();
    pendingRejectEnv.env.mediaDevices!.enumerateDevices = () =>
      new Promise((_, reject) => {
        rejectLate = reject;
      });
    const pendingRejectView = render(
      <TactileStemPanel
        sessionPlaying={false}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        environment={pendingRejectEnv.env}
      />,
    );
    pendingRejectView.unmount();
    await act(async () => {
      rejectLate(new Error("late failure"));
    });
  });

  it("supports clock-locked discrete multichannel routing on 6-channel interfaces and restores stereo on stop", async () => {
    const fake = makePanelEnv({ devices: [{ kind: "audiooutput", deviceId: "shaker-1", label: "USB Bass Shaker" }] });
    const ctx = fake.env.createContext!();
    (ctx as unknown as { destination: { maxChannelCount: number } }).destination = {
      maxChannelCount: 6,
    };
    const merger = { connect: vi.fn(), disconnect: vi.fn() } as unknown as ChannelMergerNode;
    let activeRoute: unknown = null;
    const audioGraph = {
      maxChannelCount: 6,
      setDiscreteMultichannelRoute: vi.fn((r: unknown) => {
        activeRoute = r;
        return null;
      }),
      getDiscreteMultichannelRoute: () => activeRoute,
      getDiscreteMultichannelOutput: () =>
        activeRoute ? { context: ctx, merger, route: activeRoute, disconnect: vi.fn() } : null,
    } as unknown as AudioGraph;

    const { unmount } = render(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        audioGraph={audioGraph}
        environment={fake.env}
      />,
    );

    // Switch to discrete multichannel mode (6 ch).
    fireEvent.click(screen.getByRole("button", { name: /Discrete multichannel/i }));
    fireEvent.change(screen.getByLabelText("Headphone stereo pair"), { target: { value: "0:1" } });
    fireEvent.change(screen.getByLabelText("Tactile stereo pair"), { target: { value: "4:5" } });

    for (const box of screen.getAllByRole("checkbox")) {
      fireEvent.click(box);
    }
    fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Stop tactile stem" })).toBeVisible();
    });
    expect(audioGraph.setDiscreteMultichannelRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        totalChannels: 6,
        headphoneChannels: [0, 1],
        tactileChannels: [4, 5],
      }),
      expect.anything(),
    );

    fireEvent.click(screen.getByRole("button", { name: "Stop tactile stem" }));
    await waitFor(() => {
      expect(audioGraph.setDiscreteMultichannelRoute).toHaveBeenCalledWith(null, expect.anything());
    });
    unmount();
  });

  it("keeps a running discrete multichannel stem when the initial device list resolves after Start", async () => {
    let resolveDevices!: (devices: { kind: string; deviceId: string; label: string }[]) => void;
    const lateDevices = new Promise<{ kind: string; deviceId: string; label: string }[]>((resolve) => {
      resolveDevices = resolve;
    });
    const fake = makePanelEnv();
    const env = {
      ...fake.env,
      mediaDevices: { enumerateDevices: () => lateDevices },
    } as unknown as TactileStemEnvironment;
    const ctx = env.createContext!();
    (ctx as unknown as { destination: { maxChannelCount: number } }).destination = {
      maxChannelCount: 6,
    };
    const merger = { connect: vi.fn(), disconnect: vi.fn() } as unknown as ChannelMergerNode;
    let activeRoute: unknown = null;
    const audioGraph = {
      maxChannelCount: 6,
      setDiscreteMultichannelRoute: vi.fn((r: unknown) => {
        activeRoute = r;
        return null;
      }),
      getDiscreteMultichannelRoute: () => activeRoute,
      getDiscreteMultichannelOutput: () =>
        activeRoute ? { context: ctx, merger, route: activeRoute, disconnect: vi.fn() } : null,
    } as unknown as AudioGraph;

    const { unmount } = render(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        audioGraph={audioGraph}
        environment={env}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Discrete multichannel/i }));
    for (const box of screen.getAllByRole("checkbox")) {
      fireEvent.click(box);
    }
    fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Stop tactile stem" })).toBeVisible();
    });

    await act(async () => {
      resolveDevices([{ kind: "audiooutput", deviceId: "shaker-1", label: "USB Bass Shaker" }]);
      await lateDevices;
    });

    expect(screen.getByRole("button", { name: "Stop tactile stem" })).toBeVisible();
    expect(audioGraph.setDiscreteMultichannelRoute).not.toHaveBeenCalledWith(null, expect.anything());
    unmount();
  });

  it("aborts a pending secondary-sink start when parent playback stops and creates zero oscillators", async () => {
    let resolveSink!: () => void;
    const sinkDeferred = new Promise<void>((resolve) => {
      resolveSink = resolve;
    });
    const createOscillator = vi.fn();
    const close = vi.fn().mockResolvedValue(undefined);
    const env = {
      mediaDevices: {
        enumerateDevices: vi.fn().mockResolvedValue([
          { kind: "audiooutput", deviceId: "transducer-delay", label: "Delayed Transducer" },
        ]),
      } as unknown as MediaDevices,
      window: {
        AudioContext: class {
          setSinkId() {
            return Promise.resolve();
          }
        },
      } as unknown as Window,
      createContext: () =>
        ({
          state: "suspended",
          currentTime: 0,
          setSinkId: vi.fn(() => sinkDeferred),
          resume: vi.fn().mockResolvedValue(undefined),
          close,
          createOscillator,
        }) as unknown as ReturnType<NonNullable<NonNullable<Parameters<typeof TactileStemPanel>[0]["environment"]>["createContext"]>>,
    };

    const { rerender } = render(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        environment={env}
      />,
    );
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "Delayed Transducer" })).toBeInTheDocument(),
    );
    for (const box of screen.getAllByRole("checkbox")) {
      fireEvent.click(box);
    }
    fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));

    // Parent stops before setSinkId resolves -> screen resets and pending start aborts
    rerender(
      <TactileStemPanel
        sessionPlaying={false}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        environment={env}
      />,
    );
    await act(async () => {
      resolveSink();
      await sinkDeferred;
    });

    expect(createOscillator).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Stop tactile stem" })).not.toBeInTheDocument();
    for (const box of screen.getAllByRole("checkbox")) {
      expect(box).not.toBeChecked();
    }
  });

  it("binds discrete route teardown to its owning output instance so an earlier stop cannot clear a newer start", async () => {
    const installedOutputs: object[] = [];
    let currentOutput: object | null = null;
    let currentOwner: unknown = null;
    const setRoute = vi.fn((route: unknown, expectedOwner?: unknown) => {
      if (route === null) {
        if (expectedOwner !== undefined && currentOwner !== expectedOwner && currentOutput !== expectedOwner) {
          return null;
        }
        currentOutput = null;
        currentOwner = null;
        return null;
      }
      currentOwner = expectedOwner ?? Symbol("route");
      const fakeGain = () => ({ gain: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() });
      const fakeOsc = () => ({ type: "sine", frequency: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() }, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn() });
      const fakeFilter = () => ({ type: "lowpass", frequency: { value: 0 }, Q: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() });
      const fakeShaper = () => ({ curve: null, oversample: "none", connect: vi.fn(), disconnect: vi.fn() });
      const out = {
        context: {
          state: "running",
          currentTime: 1,
          destination: { maxChannelCount: 6 },
          createOscillator: fakeOsc,
          createGain: fakeGain,
          createBiquadFilter: fakeFilter,
          createWaveShaper: fakeShaper,
        },
        merger: { connect: vi.fn(), disconnect: vi.fn() },
        route,
        disconnect: vi.fn(),
      };
      installedOutputs.push(out);
      currentOutput = out;
      return null;
    });
    const host = {
      maxChannelCount: 6,
      setDiscreteMultichannelRoute: setRoute,
      getDiscreteMultichannelOutput: () => currentOutput,
      getDiscreteMultichannelRoute: () => (currentOutput ? (currentOutput as { route: unknown }).route : null),
    };

    render(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        audioGraph={host as unknown as NonNullable<Parameters<typeof TactileStemPanel>[0]["audioGraph"]>}
        environment={{ maxChannelCount: 6, createDoseLimiter: fakeDoseLimiter }}
      />,
    );
    for (const box of screen.getAllByRole("checkbox")) {
      fireEvent.click(box);
    }
    fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));
    expect(installedOutputs).toHaveLength(1);
    const firstOutput = installedOutputs[0];

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Stop tactile stem" })).toBeInTheDocument(),
    );
    // Stop triggers 12 ms settling timer on first controller; immediately re-start before it settles
    fireEvent.click(screen.getByRole("button", { name: "Stop tactile stem" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Start tactile stem" })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));
    await waitFor(() => expect(installedOutputs).toHaveLength(2));
    const secondOutput = installedOutputs[1];

    // Wait past the 12 ms settle of the first stop callback -> second route MUST remain installed!
    await new Promise((r) => setTimeout(r, 40));
    expect(currentOutput).toBe(secondOutput);
    expect(currentOutput).not.toBe(firstOutput);
  });

  it("cancels a pending secondary-sink start when Choose output device switches from sink A to sink B", async () => {
    let resolveSinkA!: () => void;
    const sinkADeferred = new Promise<void>((resolve) => {
      resolveSinkA = resolve;
    });
    const createOscillator = vi.fn();
    const close = vi.fn().mockResolvedValue(undefined);
    const env = {
      mediaDevices: {
        enumerateDevices: vi.fn().mockResolvedValue([
          { kind: "audiooutput", deviceId: "sink-a", label: "Transducer A" },
        ]),
        selectAudioOutput: vi.fn().mockResolvedValue({
          kind: "audiooutput",
          deviceId: "sink-b",
          label: "Transducer B",
        }),
      } as unknown as MediaDevices,
      window: {
        AudioContext: class {
          setSinkId() {
            return Promise.resolve();
          }
        },
      } as unknown as Window,
      createContext: () =>
        ({
          state: "suspended",
          currentTime: 0,
          setSinkId: vi.fn(() => sinkADeferred),
          resume: vi.fn().mockResolvedValue(undefined),
          close,
          createOscillator,
        }) as unknown as ReturnType<NonNullable<NonNullable<Parameters<typeof TactileStemPanel>[0]["environment"]>["createContext"]>>,
    };

    render(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        environment={env}
      />,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Tactile output device")).toHaveValue("sink-a"),
    );
    for (const box of screen.getAllByRole("checkbox")) {
      fireEvent.click(box);
    }
    fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));

    // While sink-a setSinkId is pending, use Choose output device to pick sink-b
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Choose output device…" }));
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Tactile output device")).toHaveValue("sink-b"),
    );

    // Release pending sink-a setSinkId -> zero oscillators created and panel stays idle
    await act(async () => {
      resolveSinkA();
      await Promise.resolve();
    });
    expect(createOscillator).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Stop tactile stem" })).not.toBeInTheDocument();
  });

  it("restores stereo on Stop after a live seek rebuilds the discrete multichannel merger", async () => {
    const listeners = new Set<(next: unknown) => void>();
    const makeMerger = () => ({ connect: vi.fn(), disconnect: vi.fn() });
    const fakeGain = () => ({ gain: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() });
    const fakeOsc = () => ({ type: "sine", frequency: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() }, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn() });
    const fakeFilter = () => ({ type: "lowpass", frequency: { value: 0 }, Q: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() });
    const fakeShaper = () => ({ curve: null, oversample: "none", connect: vi.fn(), disconnect: vi.fn() });
    const sharedCtx = {
      state: "running",
      currentTime: 1,
      destination: { maxChannelCount: 6, channelCount: 2, channelInterpretation: "speakers" },
      createOscillator: fakeOsc,
      createGain: fakeGain,
      createBiquadFilter: fakeFilter,
      createWaveShaper: fakeShaper,
    };
    let currentOutput: { context: unknown; merger: ReturnType<typeof makeMerger>; route: unknown; disconnect: ReturnType<typeof vi.fn> } | null = null;
    let currentOwner: unknown = null;
    const host = {
      maxChannelCount: 6,
      setDiscreteMultichannelRoute: vi.fn((route: unknown, expectedOwner?: unknown) => {
        if (route === null) {
          if (expectedOwner !== undefined && currentOwner !== expectedOwner && currentOutput !== expectedOwner) {
            return null;
          }
          currentOutput = null;
          currentOwner = null;
          sharedCtx.destination.channelCount = 2;
          sharedCtx.destination.channelInterpretation = "speakers";
          return null;
        }
        currentOwner = expectedOwner ?? Symbol("route");
        sharedCtx.destination.channelCount = 6;
        sharedCtx.destination.channelInterpretation = "discrete";
        currentOutput = { context: sharedCtx, merger: makeMerger(), route, disconnect: vi.fn() };
        return null;
      }),
      getDiscreteMultichannelOutput: () => currentOutput,
      getDiscreteMultichannelRoute: () => currentOutput?.route ?? null,
      onDiscreteOutputReattached: (listener: (next: unknown) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };

    render(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        audioGraph={host as unknown as NonNullable<Parameters<typeof TactileStemPanel>[0]["audioGraph"]>}
        environment={{ maxChannelCount: 6, createDoseLimiter: fakeDoseLimiter }}
      />,
    );
    for (const box of screen.getAllByRole("checkbox")) {
      fireEvent.click(box);
    }
    fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Stop tactile stem" })).toBeInTheDocument(),
    );
    expect(sharedCtx.destination.channelCount).toBe(6);

    // Simulate seek rebuilding the merger while preserving logical route owner
    const rebuiltMerger = makeMerger();
    currentOutput = {
      context: sharedCtx,
      merger: rebuiltMerger,
      route: currentOutput!.route,
      disconnect: vi.fn(),
    };
    for (const listener of listeners) {
      listener(currentOutput);
    }

    // Pressing Stop tactile stem must clear the rebuilt route and restore 2-ch stereo
    fireEvent.click(screen.getByRole("button", { name: "Stop tactile stem" }));
    await waitFor(() => {
      expect(sharedCtx.destination.channelCount).toBe(2);
      expect(sharedCtx.destination.channelInterpretation).toBe("speakers");
      expect(currentOutput).toBeNull();
    });
  });

  it("cancels a pending secondary-sink start when Refresh devices removes the selected sink", async () => {
    let resolveSinkA!: () => void;
    const sinkADeferred = new Promise<void>((resolve) => {
      resolveSinkA = resolve;
    });
    let enumCalls = 0;
    const createOscillator = vi.fn();
    const close = vi.fn().mockResolvedValue(undefined);
    const env = {
      mediaDevices: {
        enumerateDevices: vi.fn(async () => {
          enumCalls += 1;
          return enumCalls === 1
            ? [{ kind: "audiooutput", deviceId: "sink-a", label: "Transducer A" }]
            : [{ kind: "audiooutput", deviceId: "sink-b", label: "Transducer B" }];
        }),
      } as unknown as MediaDevices,
      window: {
        AudioContext: class {
          setSinkId() {
            return Promise.resolve();
          }
        },
      } as unknown as Window,
      createContext: () =>
        ({
          state: "suspended",
          currentTime: 0,
          setSinkId: vi.fn(() => sinkADeferred),
          resume: vi.fn().mockResolvedValue(undefined),
          close,
          createOscillator,
        }) as unknown as ReturnType<NonNullable<NonNullable<Parameters<typeof TactileStemPanel>[0]["environment"]>["createContext"]>>,
    };

    render(
      <TactileStemPanel
        sessionPlaying={true}
        rhythm={{ kind: "steady", rhythmHz: 40 }}
        environment={env}
      />,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Tactile output device")).toHaveValue("sink-a"),
    );
    for (const box of screen.getAllByRole("checkbox")) {
      fireEvent.click(box);
    }
    fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh devices" }));
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Tactile output device")).toHaveValue("sink-b"),
    );

    await act(async () => {
      resolveSinkA();
      await Promise.resolve();
    });
    expect(createOscillator).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Stop tactile stem" })).not.toBeInTheDocument();
  });

  it("refuses discrete routing when the dose limiter cannot start, and releases the route", async () => {
    for (const [limiterFactory, message] of [
      [() => Promise.reject(new Error("integrity check failed")), "integrity check failed"],
      [undefined, "This browser cannot run the tactile vibration-dose limiter."],
    ] as const) {
      const fake = makePanelEnv({ devices: [{ kind: "audiooutput", deviceId: "shaker-1", label: "USB Bass Shaker" }] });
      const ctx = fake.env.createContext!();
      (ctx as unknown as { destination: { maxChannelCount: number } }).destination = { maxChannelCount: 6 };
      let activeRoute: unknown = null;
      const audioGraph = {
        maxChannelCount: 6,
        setDiscreteMultichannelRoute: vi.fn((r: unknown) => {
          activeRoute = r;
          return null;
        }),
        getDiscreteMultichannelRoute: () => activeRoute,
        getDiscreteMultichannelOutput: () =>
          activeRoute ? { context: ctx, merger: { connect: vi.fn() }, route: activeRoute, disconnect: vi.fn() } : null,
      } as unknown as AudioGraph;
      const env = { ...fake.env, createDoseLimiter: limiterFactory };
      const { unmount } = render(
        <TactileStemPanel sessionPlaying={true} rhythm={{ kind: "steady", rhythmHz: 40 }} audioGraph={audioGraph} environment={env} />,
      );
      fireEvent.click(screen.getByRole("button", { name: /Discrete multichannel/i }));
      for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
      fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));
      await waitFor(() => expect(screen.getByText(message)).toBeInTheDocument());
      expect(audioGraph.setDiscreteMultichannelRoute).toHaveBeenLastCalledWith(null, expect.anything());
      expect(screen.queryByRole("button", { name: "Stop tactile stem" })).not.toBeInTheDocument();
      unmount();
    }
  });

  it("drops a dose limiter that arrives after the session ended, without attaching or reporting", async () => {
    const fake = makePanelEnv({ devices: [{ kind: "audiooutput", deviceId: "shaker-1", label: "USB Bass Shaker" }] });
    const ctx = fake.env.createContext!();
    (ctx as unknown as { destination: { maxChannelCount: number } }).destination = { maxChannelCount: 6 };
    let activeRoute: unknown = null;
    const merger = { connect: vi.fn() };
    const audioGraph = {
      maxChannelCount: 6,
      setDiscreteMultichannelRoute: vi.fn((r: unknown) => {
        activeRoute = r;
        return null;
      }),
      getDiscreteMultichannelRoute: () => activeRoute,
      getDiscreteMultichannelOutput: () =>
        activeRoute ? { context: ctx, merger, route: activeRoute, disconnect: vi.fn() } : null,
    } as unknown as AudioGraph;
    let deliver!: (limiter: Awaited<ReturnType<typeof fakeDoseLimiter>>) => void;
    const env = {
      ...fake.env,
      createDoseLimiter: () => new Promise<Awaited<ReturnType<typeof fakeDoseLimiter>>>((resolve) => (deliver = resolve)),
    };
    const { rerender } = render(
      <TactileStemPanel sessionPlaying={true} rhythm={{ kind: "steady", rhythmHz: 40 }} audioGraph={audioGraph} environment={env} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Discrete multichannel/i }));
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" }));
    await waitFor(() => expect(audioGraph.setDiscreteMultichannelRoute).toHaveBeenCalledTimes(1));
    rerender(
      <TactileStemPanel sessionPlaying={false} rhythm={{ kind: "steady", rhythmHz: 40 }} audioGraph={audioGraph} environment={env} />,
    );
    const limiter = await fakeDoseLimiter();
    await act(async () => deliver(limiter));
    expect(limiter.stop).toHaveBeenCalledOnce();
    expect(limiter.node.connect).not.toHaveBeenCalled();
    expect(audioGraph.setDiscreteMultichannelRoute).toHaveBeenLastCalledWith(null, expect.anything());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
