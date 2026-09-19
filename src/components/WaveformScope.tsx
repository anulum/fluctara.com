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
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");

    const reduceMotion = () =>
      media.matches || document.documentElement.dataset.reduceMotion === "true";

    const strokeColour = () =>
      getComputedStyle(canvas).getPropertyValue("--accent").trim() || "#54dcee";

    const drawStatic = () => {
      cancelAnimationFrame(frame);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.lineWidth = 2;
      ctx.strokeStyle = strokeColour();
      ctx.beginPath();
      ctx.moveTo(0, canvas.height / 2);
      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.stroke();
    };

    const draw = () => {
      if (reduceMotion()) {
        drawStatic();
        return;
      }
      frame = requestAnimationFrame(draw);
      analyser.getByteTimeDomainData(buffer);
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);
      ctx.lineWidth = 2;
      ctx.strokeStyle = strokeColour();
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

    const redraw = () => {
      cancelAnimationFrame(frame);
      draw();
    };
    const observer = new MutationObserver(redraw);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-reduce-motion", "data-theme", "data-high-contrast"],
    });
    media.addEventListener("change", redraw);
    redraw();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      media.removeEventListener("change", redraw);
    };
  }, [analyser, active]);

  return (
    <canvas
      ref={canvasRef}
      width={600}
      height={96}
      aria-hidden="true"
      className="h-24 w-full rounded-lg border border-border bg-surface-2"
    />
  );
}
