// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — QuadratureFieldCanvas unit & lifecycle tests

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultControls, defaultStudy } from "@/lib/cymatics/contracts";
import { cymaticsMessages } from "@/lib/cymatics/messages";
import * as rendererMod from "@/lib/cymatics/quadrature-renderer";
import { QuadratureFieldCanvas, resolveAcousticSeconds } from "./QuadratureFieldCanvas";

const m = cymaticsMessages("en");

function fakeAnalyser(): AnalyserNode {
  return {
    fftSize: 64,
    frequencyBinCount: 32,
    context: { sampleRate: 48_000 },
    getFloatFrequencyData: (buf: Float32Array) => buf.fill(-100),
    getFloatTimeDomainData: (buf: Float32Array) => buf.fill(0.2),
  } as unknown as AnalyserNode;
}

describe("QuadratureFieldCanvas", () => {
  let rafCbs: Map<number, FrameRequestCallback>;
  let nextRaf: number;

  beforeEach(() => {
    rafCbs = new Map();
    nextRaf = 1;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb: FrameRequestCallback) => {
      const id = nextRaf++;
      rafCbs.set(id, cb);
      return id;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id: number) => {
      rafCbs.delete(id);
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("computes ear-arrival acoustic seconds from unlocked, outputTimestamp, and contextTime snapshots", () => {
    expect(resolveAcousticSeconds(1250, 1000, null)).toBeCloseTo(0.25, 6);
    expect(
      resolveAcousticSeconds(1250, 1000, {
        playing: false,
        contextTimeS: 5,
        outputContextTimeS: 5,
        outputPerformanceTimeMs: 1000,
        outputLatencyS: 0.01,
      }),
    ).toBeCloseTo(0.25, 6);
    expect(
      resolveAcousticSeconds(1020, 1000, {
        playing: true,
        contextTimeS: 4.5,
        outputContextTimeS: 4.0,
        outputPerformanceTimeMs: 1000,
        outputLatencyS: 0.01,
      }),
    ).toBeCloseTo(4.01, 6);
    expect(
      resolveAcousticSeconds(1020, 1000, {
        playing: true,
        contextTimeS: 3.0,
        outputContextTimeS: null,
        outputPerformanceTimeMs: null,
        outputLatencyS: 0.02,
      }),
    ).toBeCloseTo(2.98, 6);
  });

  it("renders frames when active, handles render failures and context loss, and disposes cleanly", async () => {
    let healthy = true;
    let renderOk = true;
    let triggerLost: (() => void) | undefined;
    const dispose = vi.fn();
    const renderFrame = vi.fn(() => renderOk);

    vi.spyOn(rendererMod, "createQuadratureRenderer").mockImplementation(async (_canvas, opts) => {
      triggerLost = opts?.onContextLost;
      return {
        backend: "webgl2",
        get healthy() {
          return healthy;
        },
        render: renderFrame,
        dispose,
      };
    });

    const controls = { ...defaultControls(), study: defaultStudy("scpn"), colour_scheme: "scpn" as const };
    const view = render(
      <QuadratureFieldCanvas
        active={false}
        analyser={null}
        audioClock={null}
        controls={controls}
        phaseOffsetDeg={30}
        m={m}
      />,
    );
    expect(screen.getByTestId("cymatics-quadrature-canvas")).toHaveAttribute("data-backend", "idle");

    const analyser = fakeAnalyser();
    view.rerender(
      <QuadratureFieldCanvas
        active={true}
        analyser={analyser}
        audioClock={() => ({
          playing: true,
          contextTimeS: 1.5,
          outputContextTimeS: 1.49,
          outputPerformanceTimeMs: 1000,
          outputLatencyS: 0.01,
        })}
        controls={controls}
        phaseOffsetDeg={45}
        m={m}
      />,
    );

    await waitFor(() =>
      expect(screen.getByTestId("cymatics-quadrature-canvas")).toHaveAttribute(
        "data-backend",
        "webgl2",
      ),
    );
    expect(screen.getByTestId("cymatics-quadrature-status")).toHaveTextContent("(WEBGL2)");

    const firstTick = rafCbs.entries().next().value as [number, FrameRequestCallback];
    rafCbs.delete(firstTick[0]);
    act(() => {
      firstTick[1](1010);
    });
    expect(renderFrame).toHaveBeenCalledOnce();

    // Second tick where render() returns false marks backend unavailable:
    renderOk = false;
    const secondTick = rafCbs.entries().next().value as [number, FrameRequestCallback];
    rafCbs.delete(secondTick[0]);
    act(() => {
      secondTick[1](1018);
    });
    expect(screen.getByTestId("cymatics-quadrature-canvas")).toHaveAttribute(
      "data-backend",
      "unavailable",
    );

    // Context loss callback also marks backend unavailable; stale tick with healthy=false exits cleanly:
    renderOk = true;
    view.rerender(
      <QuadratureFieldCanvas
        active={true}
        analyser={fakeAnalyser()}
        audioClock={null}
        controls={controls}
        phaseOffsetDeg={0}
        m={m}
      />,
    );
    await waitFor(() => expect(rafCbs.size).toBeGreaterThan(0));
    healthy = false;
    act(() => {
      triggerLost?.();
    });
    const staleTick = rafCbs.entries().next().value as [number, FrameRequestCallback];
    act(() => {
      staleTick[1](1100);
    });

    view.unmount();
    expect(dispose).toHaveBeenCalled();

    // Unhealthy initial renderer + unmount before async creation resolves:
    let resolveDeferred!: (r: rendererMod.QuadratureRenderer) => void;
    vi.spyOn(rendererMod, "createQuadratureRenderer").mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveDeferred = res;
        }),
    );
    const earlyUnmount = render(
      <QuadratureFieldCanvas
        active={true}
        analyser={fakeAnalyser()}
        audioClock={null}
        controls={controls}
        phaseOffsetDeg={0}
        m={m}
      />,
    );
    earlyUnmount.unmount();
    const lateDispose = vi.fn();
    await act(async () => {
      resolveDeferred({
        backend: "unavailable",
        healthy: false,
        render: () => false,
        dispose: lateDispose,
      });
    });
    expect(lateDispose).toHaveBeenCalledOnce();

    vi.spyOn(rendererMod, "createQuadratureRenderer").mockResolvedValueOnce({
      backend: "unavailable",
      healthy: false,
      render: () => false,
      dispose: vi.fn(),
    });
    const deadView = render(
      <QuadratureFieldCanvas
        active={true}
        analyser={fakeAnalyser()}
        audioClock={null}
        controls={controls}
        phaseOffsetDeg={0}
        m={m}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("cymatics-quadrature-canvas")).toHaveAttribute(
        "data-backend",
        "unavailable",
      ),
    );
    deadView.unmount();
  });
});
