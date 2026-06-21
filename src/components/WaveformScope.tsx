// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Oscilloscope: draws the live time-domain waveform from an analyser
"use client";

import { useEffect, useRef } from "react";

export function WaveformScope({
  analyser,
  active,
}: {
  analyser: AnalyserNode | null;
  active: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!analyser || !active) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const buffer = new Uint8Array(analyser.fftSize);
    let frame = 0;

    const draw = () => {
      frame = requestAnimationFrame(draw);
      analyser.getByteTimeDomainData(buffer);
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#5b8cff";
      ctx.beginPath();
      const step = width / buffer.length;
      for (let i = 0; i < buffer.length; i += 1) {
        const amplitude = buffer[i] / 128 - 1; // 0…255 → -1…1
        const x = i * step;
        const y = height / 2 + (amplitude * height) / 2;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    draw();
    return () => cancelAnimationFrame(frame);
  }, [analyser, active]);

  return (
    <canvas
      ref={canvasRef}
      width={600}
      height={96}
      aria-label="Waveform oscilloscope"
      className="h-24 w-full rounded-lg border border-border bg-surface-2"
    />
  );
}
