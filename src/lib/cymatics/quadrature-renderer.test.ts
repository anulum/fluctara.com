// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tri-backend WebGPU / WebGL2 / Canvas2D quadrature renderer unit tests

import { describe, expect, it, vi } from "vitest";
import { KINDS, defaultStudy } from "./contracts";
import {
  createQuadratureRenderer,
  packQuadratureUniforms,
  type MinimalGpuDevice,
  type MinimalGpuEntry,
} from "./quadrature-renderer";

function sampleParams(kind: (typeof KINDS)[number] = "chladni", palette: "scpn" | "chakra" = "scpn") {
  return {
    study: defaultStudy(kind),
    palette,
    angleRad: 0.4,
    livePeakHz: 120 as number | null,
    liveRms: 0.5,
  };
}

describe("quadrature-renderer backends and uniform packing", () => {
  it("packs 16-byte-aligned uniforms across all six cymatic study kinds and 2..5 stop palettes", () => {
    const out = new Float32Array(32);
    for (const kind of KINDS) {
      packQuadratureUniforms(out, 320, 180, {
        ...sampleParams(kind, kind === "scpn" ? "chakra" : "scpn"),
        livePeakHz: kind === "faraday" ? null : 120,
      });
      expect(out[0]).toBeCloseTo(320 / 180, 5);
      expect(out[7]).toBeGreaterThanOrEqual(2);
    }
  });

  it("renders via WebGPU when an adapter and context are present, and handles device.lost", async () => {
    let resolveLost!: () => void;
    const lostPromise = new Promise<void>((res) => {
      resolveLost = res;
    });
    const writeBuffer = vi.fn();
    const submit = vi.fn();
    const unconfigure = vi.fn();
    const destroyBuf = vi.fn();
    const destroyDev = vi.fn();
    const draw = vi.fn();

    const mockDevice: MinimalGpuDevice = {
      lost: lostPromise,
      createShaderModule: vi.fn(() => ({})),
      createBuffer: vi.fn(() => ({ destroy: destroyBuf })),
      createBindGroupLayout: vi.fn(() => ({})),
      createPipelineLayout: vi.fn(() => ({})),
      createRenderPipeline: vi.fn(() => ({})),
      createBindGroup: vi.fn(() => ({})),
      createCommandEncoder: vi.fn(() => ({
        beginRenderPass: () => ({
          setPipeline: vi.fn(),
          setBindGroup: vi.fn(),
          draw,
          end: vi.fn(),
        }),
        finish: () => ({}),
      })),
      queue: { writeBuffer, submit },
      destroy: destroyDev,
    };

    const gpu: MinimalGpuEntry = {
      getPreferredCanvasFormat: () => "bgra8unorm",
      requestAdapter: async () => ({
        requestDevice: async () => mockDevice,
      }),
    };

    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 36;
    vi.spyOn(canvas, "getContext").mockImplementation(((kind: string) => {
      if (kind === "webgpu") {
        return {
          configure: vi.fn(),
          getCurrentTexture: () => ({ createView: () => ({}) }),
          unconfigure,
        };
      }
      return null;
    }) as unknown as typeof canvas.getContext);

    const onContextLost = vi.fn();
    const renderer = await createQuadratureRenderer(canvas, { gpu, onContextLost });
    expect(renderer.backend).toBe("webgpu");
    expect(renderer.healthy).toBe(true);
    expect(renderer.render(sampleParams("scpn"))).toBe(true);
    expect(writeBuffer).toHaveBeenCalledOnce();
    expect(draw).toHaveBeenCalledWith(3);
    expect(submit).toHaveBeenCalledOnce();

    // Trigger asynchronous device.lost while active:
    resolveLost();
    await lostPromise;
    expect(renderer.healthy).toBe(false);
    expect(onContextLost).toHaveBeenCalledOnce();
    expect(renderer.render(sampleParams("scpn"))).toBe(false);

    renderer.dispose();
    expect(destroyBuf).toHaveBeenCalledOnce();
    expect(unconfigure).toHaveBeenCalledOnce();
    expect(destroyDev).toHaveBeenCalledOnce();

    // WebGPU device without `lost` promise + disposed before `lost` resolves:
    let resolveDisposedLost!: () => void;
    const disposedLost = new Promise<void>((res) => {
      resolveDisposedLost = res;
    });
    const r2 = await createQuadratureRenderer(canvas, {
      gpu: {
        getPreferredCanvasFormat: () => "rgba8unorm",
        requestAdapter: async () => ({
          requestDevice: async () => ({ ...mockDevice, lost: disposedLost }),
        }),
      },
      onContextLost,
    });
    r2.dispose();
    resolveDisposedLost();
    await disposedLost;
    expect(onContextLost).toHaveBeenCalledOnce();

    const rNoLost = await createQuadratureRenderer(canvas, {
      gpu: {
        getPreferredCanvasFormat: () => "rgba8unorm",
        requestAdapter: async () => ({
          requestDevice: async () => ({ ...mockDevice, lost: undefined }),
        }),
      },
    });
    expect(rNoLost.backend).toBe("webgpu");
    rNoLost.dispose();
  });

  it("falls through WebGPU and WebGL2 failure modes into Canvas2D and unavailable backends", async () => {
    // 1. WebGPU returns null adapter or null context or rejects -> falls through:
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const putImageData = vi.fn();
    const mock2d = {
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      putImageData,
    };

    // Exercise WebGL2 null shader, compile failures (VS & FS), and link failure:
    let glMode: "null-shader" | "vs-fail" | "fs-fail" | "link-fail" | "ok" | "none" = "null-shader";
    let glContextLost = false;
    const mockGl = {
      VERTEX_SHADER: 0x8b31,
      FRAGMENT_SHADER: 0x8b30,
      COMPILE_STATUS: 0x8b81,
      LINK_STATUS: 0x8b82,
      TRIANGLES: 4,
      createShader: vi.fn((type: number) => (glMode === "null-shader" ? null : { type })),
      shaderSource: vi.fn(),
      compileShader: vi.fn(),
      getShaderParameter: vi.fn((shader: { type: number }) => {
        if (glMode === "vs-fail" && shader.type === 0x8b31) return false;
        if (glMode === "fs-fail" && shader.type === 0x8b30) return false;
        return true;
      }),
      deleteShader: vi.fn(),
      createProgram: vi.fn(() => ({})),
      attachShader: vi.fn(),
      linkProgram: vi.fn(),
      getProgramParameter: vi.fn(() => glMode !== "link-fail"),
      deleteProgram: vi.fn(),
      createVertexArray: vi.fn(() => ({})),
      deleteVertexArray: vi.fn(),
      getUniformLocation: vi.fn(() => ({})),
      viewport: vi.fn(),
      useProgram: vi.fn(),
      bindVertexArray: vi.fn(),
      uniform4fv: vi.fn(),
      drawArrays: vi.fn(),
      isContextLost: () => glContextLost,
    };

    vi.spyOn(canvas, "getContext").mockImplementation(((kind: string) => {
      if (kind === "webgpu") return null;
      if (kind === "webgl2") return glMode === "none" ? null : mockGl;
      if (kind === "2d") return mock2d;
      return null;
    }) as unknown as typeof canvas.getContext);

    // Null adapter:
    const rNullAdapter = await createQuadratureRenderer(canvas, {
      gpu: { getPreferredCanvasFormat: () => "bgra8unorm", requestAdapter: async () => null },
    });
    expect(rNullAdapter.backend).toBe("canvas2d");
    expect(rNullAdapter.render(sampleParams("chladni", "scpn"))).toBe(true);
    // Same size & palette reuses cached ImageData & LUT; resizing & changing palette rebuilds:
    expect(rNullAdapter.render(sampleParams("chladni", "scpn"))).toBe(true);
    canvas.width = 24;
    expect(rNullAdapter.render(sampleParams("faraday", "chakra"))).toBe(true);
    expect(rNullAdapter.render({ ...sampleParams("faraday", "chakra"), cvdDeficiency: "protanopia" })).toBe(true);
    document.documentElement.dataset.cvdPalette = "tritanopia";
    const cvdUniforms = new Float32Array(28);
    packQuadratureUniforms(cvdUniforms, 16, 16, sampleParams("chladni", "scpn"));
    expect(cvdUniforms[7]).toBe(3);
    packQuadratureUniforms(cvdUniforms, 16, 16, { ...sampleParams("chladni", "scpn"), cvdDeficiency: "protanopia" });
    expect(cvdUniforms[7]).toBe(3);
    document.documentElement.removeAttribute("data-cvd-palette");
    rNullAdapter.dispose();
    expect(rNullAdapter.healthy).toBe(false);
    expect(rNullAdapter.render(sampleParams("chladni", "scpn"))).toBe(false);

    // Null webgpu canvas context:
    glMode = "vs-fail";
    const rVsFail = await createQuadratureRenderer(canvas, {
      gpu: {
        getPreferredCanvasFormat: () => "bgra8unorm",
        requestAdapter: async () => ({ requestDevice: async () => ({} as MinimalGpuDevice) }),
      },
    });
    expect(rVsFail.backend).toBe("canvas2d");
    rVsFail.dispose();

    // Rejecting requestAdapter + FS compile fail:
    glMode = "fs-fail";
    const rFsFail = await createQuadratureRenderer(canvas, {
      gpu: {
        getPreferredCanvasFormat: () => "bgra8unorm",
        requestAdapter: async () => {
          throw new Error("gpu unavailable");
        },
      },
    });
    expect(rFsFail.backend).toBe("canvas2d");
    rFsFail.dispose();

    // Link fail:
    glMode = "link-fail";
    const rLinkFail = await createQuadratureRenderer(canvas);
    expect(rLinkFail.backend).toBe("canvas2d");
    rLinkFail.dispose();

    // WebGL2 success + context lost via gl.isContextLost() and webglcontextlost event:
    glMode = "ok";
    const onLost = vi.fn();
    const rGlOk = await createQuadratureRenderer(canvas, { onContextLost: onLost });
    expect(rGlOk.backend).toBe("webgl2");
    expect(rGlOk.render(sampleParams("lissajous"))).toBe(true);
    glContextLost = true;
    expect(rGlOk.render(sampleParams("lissajous"))).toBe(false);
    expect(rGlOk.healthy).toBe(false);
    canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    expect(onLost).toHaveBeenCalledOnce();
    rGlOk.dispose();

    // Unavailable when every context returns null:
    const deadCanvas = document.createElement("canvas");
    vi.spyOn(deadCanvas, "getContext").mockReturnValue(null);
    const rDead = await createQuadratureRenderer(deadCanvas, { gpu: null });
    expect(rDead.backend).toBe("unavailable");
    expect(rDead.healthy).toBe(false);
    expect(rDead.render(sampleParams())).toBe(false);
    rDead.dispose();
  });
});
