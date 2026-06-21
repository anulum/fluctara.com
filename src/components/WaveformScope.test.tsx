// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the oscilloscope
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WaveformScope } from "./WaveformScope";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("WaveformScope", () => {
  it("renders a canvas and does nothing without an analyser", () => {
    render(<WaveformScope analyser={null} active />);
    expect(screen.getByLabelText("Waveform oscilloscope")).toBeInTheDocument();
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
