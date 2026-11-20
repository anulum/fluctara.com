// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio-clock-locked 60/120 FPS WebGPU/WebGL2 isoluminant quadrature viewport

import { useEffect, useRef, useState } from "react";
import type { ImageControls } from "@/lib/cymatics/contracts";
import type { Messages } from "@/lib/cymatics/messages";
import {
  extractAudioPeakAndRms,
  quadratureAngleRad,
  resolveStudyDriverHz,
} from "@/lib/cymatics/quadrature-field";
import {
  createQuadratureRenderer,
  type MinimalGpuEntry,
  type QuadratureBackendKind,
  type QuadratureRenderer,
} from "@/lib/cymatics/quadrature-renderer";
import { audioClockReading, type AudioClockReader, type AudioClockSnapshot } from "@/lib/visual-dose";

/** Resolve the ear-arrival acoustic timestamp in seconds at `rafMs`. */
export function resolveAcousticSeconds(
  rafMs: number,
  fallbackStartMs: number,
  snap: AudioClockSnapshot | null,
): number {
  if (!snap || !snap.playing) return Math.max(0, (rafMs - fallbackStartMs) / 1_000);
  const ctxSec =
    snap.outputContextTimeS !== null && snap.outputPerformanceTimeMs !== null
      ? snap.outputContextTimeS + (rafMs - snap.outputPerformanceTimeMs) / 1_000
      : snap.contextTimeS;
  return Math.max(0, ctxSec - snap.outputLatencyS);
}

/** Props for {@link QuadratureFieldCanvas}. */
export interface QuadratureFieldCanvasProps {
  /** Whether real-time rendering is permitted and playing. */
  readonly active: boolean;
  /** Shared player `AnalyserNode` providing native Blackman spectral/time windows. */
  readonly analyser: AnalyserNode | null;
  /** Read-only `AudioContext.getOutputTimestamp()` + `outputLatency` reader. */
  readonly audioClock: AudioClockReader | null;
  /** Current cymatic / sacred-geometry study and palette controls. */
  readonly controls: ImageControls;
  /** Configurable audiovisual cortical phase offset in `[-180, 180]` degrees. */
  readonly phaseOffsetDeg: number;
  /** Reviewed interface labels. */
  readonly m: Messages;
  /** Optional injected WebGPU entry point for deterministic unit testing. */
  readonly gpu?: MinimalGpuEntry | null;
}

/** Render a local 60/120 FPS ITU-R BT.1702-3 isoluminant quadrature cymatic field. */
export function QuadratureFieldCanvas({
  active,
  analyser,
  audioClock,
  controls,
  phaseOffsetDeg,
  m,
  gpu,
}: QuadratureFieldCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controlsRef = useRef(controls);
  const phaseRef = useRef(phaseOffsetDeg);
  const clockRef = useRef(audioClock);

  useEffect(() => {
    controlsRef.current = controls;
    phaseRef.current = phaseOffsetDeg;
    clockRef.current = audioClock;
  }, [controls, phaseOffsetDeg, audioClock]);

  const [backend, setBackend] = useState<QuadratureBackendKind>("unavailable");

  useEffect(() => {
    if (!active || !analyser) return;
    const canvas = canvasRef.current!;

    let cancelled = false;
    let rafId = 0;
    let renderer: QuadratureRenderer | null = null;
    const freqBuf = new Float32Array(analyser.frequencyBinCount);
    const timeBuf = new Float32Array(analyser.fftSize);
    let startMs = Number.NaN;

    void createQuadratureRenderer(canvas, {
      gpu,
      onContextLost: () => setBackend("unavailable"),
    }).then((created) => {
      if (cancelled) {
        created.dispose();
        return;
      }
      renderer = created;
      setBackend(created.backend);
      if (!created.healthy) return;

      const tick = (rafMs: number) => {
        if (cancelled || !created.healthy) return;
        if (!Number.isFinite(startMs)) startMs = rafMs;
        analyser.getFloatFrequencyData(freqBuf);
        analyser.getFloatTimeDomainData(timeBuf);
        const obs = extractAudioPeakAndRms(freqBuf, timeBuf, analyser.context.sampleRate);
        const curControls = controlsRef.current;
        const acousticSeconds = resolveAcousticSeconds(
          rafMs,
          startMs,
          audioClockReading(clockRef.current),
        );
        const angleRad = quadratureAngleRad({
          acousticSeconds,
          driverHz: resolveStudyDriverHz(curControls.study, obs.peakHz),
          phaseOffsetDeg: phaseRef.current,
        });
        const ok = created.render({
          study: curControls.study,
          palette: curControls.colour_scheme,
          angleRad,
          livePeakHz: obs.peakHz,
          liveRms: obs.rms,
        });
        if (!ok) {
          setBackend("unavailable");
          return;
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      renderer?.dispose();
    };
  }, [active, analyser, gpu]);

  return (
    <div className="space-y-2">
      <canvas
        ref={canvasRef}
        width={256}
        height={144}
        aria-hidden="true"
        data-testid="cymatics-quadrature-canvas"
        data-backend={active && analyser ? backend : "idle"}
        data-active={String(active && analyser !== null)}
        data-phase-offset-deg={phaseOffsetDeg}
        className="h-36 w-full rounded-lg border border-border"
      />
      {active && analyser && backend !== "unavailable" && (
        <p data-testid="cymatics-quadrature-status" className="text-xs text-muted">
          {m.liveFieldActive} ({backend.toUpperCase()})
        </p>
      )}
    </div>
  );
}
