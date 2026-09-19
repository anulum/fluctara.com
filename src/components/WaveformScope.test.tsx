// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the oscilloscope
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WaveformScope } from "./WaveformScope";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    media: "(prefers-reduced-motion: reduce)",
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-reduce-motion");
  document.documentElement.removeAttribute("data-theme");
});

describe("WaveformScope", () => {
  it("renders a canvas and does nothing without an analyser", () => {
    const { container } = render(<WaveformScope analyser={null} active />);
    expect(container.querySelector("canvas")).toHaveAttribute("aria-hidden", "true");
  });

  it("draws a static centre line when reduced motion is requested", () => {
    document.documentElement.dataset.reduceMotion = "true";
    const ctx2d = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      lineWidth: 0,
      strokeStyle: "",
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      ctx2d as unknown as CanvasRenderingContext2D,
    );
    const request = vi.fn(() => 7);
    vi.stubGlobal("requestAnimationFrame", request);
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const analyser = {
      fftSize: 8,
      getByteTimeDomainData: vi.fn(),
    } as unknown as AnalyserNode;

    render(<WaveformScope analyser={analyser} active />);
    expect(request).not.toHaveBeenCalled();
    expect(analyser.getByteTimeDomainData).not.toHaveBeenCalled();
    expect(ctx2d.moveTo).toHaveBeenCalledWith(0, 48);
    expect(ctx2d.lineTo).toHaveBeenCalledWith(600, 48);
    document.documentElement.removeAttribute("data-reduce-motion");
  });

  it("uses the current brand accent when the colour theme changes", async () => {
    document.documentElement.dataset.reduceMotion = "true";
    vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({
      getPropertyValue: () =>
        document.documentElement.dataset.theme === "light" ? "#006c7b" : "#54dcee",
    }) as unknown as CSSStyleDeclaration);
    const ctx2d = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      lineWidth: 0,
      strokeStyle: "",
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      ctx2d as unknown as CanvasRenderingContext2D,
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const analyser = { fftSize: 8 } as AnalyserNode;
    render(<WaveformScope analyser={analyser} active />);
    expect(ctx2d.strokeStyle).toBe("#54dcee");

    document.documentElement.dataset.theme = "light";
    await waitFor(() => expect(ctx2d.strokeStyle).toBe("#006c7b"));
  });

  it("draws the waveform and cancels the frame on cleanup", () => {
    const ctx2d = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      lineWidth: 0,
      strokeStyle: "",
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      ctx2d as unknown as CanvasRenderingContext2D,
    );
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn(() => 7),
    );
    const cancel = vi.fn();
    vi.stubGlobal("cancelAnimationFrame", cancel);

    const analyser = {
      fftSize: 8,
      getByteTimeDomainData: vi.fn((b: Uint8Array) => b.fill(128)),
    } as unknown as AnalyserNode;

    const { unmount } = render(<WaveformScope analyser={analyser} active />);
    expect(analyser.getByteTimeDomainData).toHaveBeenCalled();
    expect(ctx2d.moveTo).toHaveBeenCalledTimes(1);
    expect(ctx2d.lineTo).toHaveBeenCalledTimes(7);
    expect(ctx2d.stroke).toHaveBeenCalled();

    unmount();
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it("bails when no 2d context is available", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const analyser = {
      fftSize: 8,
      getByteTimeDomainData: vi.fn(),
    } as unknown as AnalyserNode;
    render(<WaveformScope analyser={analyser} active />);
    expect(analyser.getByteTimeDomainData).not.toHaveBeenCalled();
  });

  it("does not draw while inactive", () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
    render(<WaveformScope analyser={{ fftSize: 8 } as AnalyserNode} active={false} />);
    // The effect bails before requesting a drawing context.
    expect(getContext).not.toHaveBeenCalled();
  });
});
