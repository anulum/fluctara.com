// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-Chromium WebGL2 isoluminant & red-flash invariance browser tests

import { cleanup } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { KINDS, PALETTES, defaultStudy } from "@/lib/cymatics/contracts";
import {
  SATURATED_RED_RATIO_LIMIT,
  screenRgbaFramesItuBt1702,
} from "@/lib/cymatics/quadrature-field";
import { screenRgbaFrameSpatialPattern } from "@/lib/cymatics/spatial-pattern";
import { createQuadratureRenderer } from "@/lib/cymatics/quadrature-renderer";

afterEach(() => {
  cleanup();
});

it("renders real-Chromium WebGL2 quadrature fields across all 6 studies and 6 palettes within ITU-R BT.1702-3 bounds", async () => {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 36;
  document.body.appendChild(canvas);

  try {
    const renderer = await createQuadratureRenderer(canvas, { gpu: null });
    expect(renderer.backend).toBe("webgl2");
    expect(renderer.healthy).toBe(true);

    const gl = canvas.getContext("webgl2")!;
    expect(gl).not.toBeNull();

    for (let i = 0; i < KINDS.length; i++) {
      const kind = KINDS[i];
      const palette = PALETTES[i % PALETTES.length];
      const frames: Uint8Array[] = [];

      for (let step = 0; step < 6; step++) {
        const ok = renderer.render({
          study: defaultStudy(kind),
          palette,
          angleRad: (step * Math.PI) / 3,
          livePeakHz: 110,
          liveRms: 0.45,
        });
        expect(ok).toBe(true);
        const pixels = new Uint8Array(64 * 36 * 4);
        gl.readPixels(0, 0, 64, 36, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        frames.push(pixels);
      }

      const verdict = screenRgbaFramesItuBt1702(frames, 64, 36);
      expect(verdict.passes).toBe(true);
      expect(verdict.maxLuminanceSwing).toBeLessThan(0.015);
      expect(verdict.maxFrameMeanSwing).toBeLessThan(0.005);
      expect(verdict.maxRedRatio).toBeLessThan(SATURATED_RED_RATIO_LIMIT);
      expect(verdict.maxRedTransition).toBe(0);

      for (const frame of frames) {
        const spatial = screenRgbaFrameSpatialPattern(frame, 64, 36);
        expect(spatial.passes).toBe(true);
        expect(spatial.stripePairs).toBe(0);
      }
    }

    renderer.dispose();
  } finally {
    canvas.remove();
  }
});
