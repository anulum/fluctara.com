// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — 60/120 FPS WebGPU / WebGL2 / Canvas2D isoluminant quadrature cymatic renderer

import { buildCvdIsoluminantLutRgba, cvdIsoluminantPaletteLinear, readDocumentCvdPalette } from "./palettes";
import {
  NODAL_LIMIT,
  SACRED_MANDALA_MODES,
  SPIRAL_CORE,
  VIGNETTE_RADIUS,
  buildIsoluminantLutRgba,
  isoluminantPaletteLinear,
  renderQuadratureRgbaInto,
  resolveStudyDriverHz,
  type QuadratureFrameParams,
} from "./quadrature-field";

/** Active hardware/software rendering backend driving the cymatic field canvas. */
export type QuadratureBackendKind = "webgpu" | "webgl2" | "canvas2d" | "unavailable";

/** Minimal structural WebGPU buffer interface so compilation requires zero `@webgpu/types` globals. */
export interface MinimalGpuBuffer {
  /** Release the GPU buffer allocation. */
  destroy(): void;
}

/** Minimal WebGPU render pass encoder surface. */
export interface MinimalGpuRenderPass {
  /** Bind the active WGSL render pipeline. */
  setPipeline(pipeline: unknown): void;
  /** Bind a uniform bind group at `index`. */
  setBindGroup(index: number, bindGroup: unknown): void;
  /** Emit `vertexCount` vertices for the full-screen triangle. */
  draw(vertexCount: number): void;
  /** Complete the render pass. */
  end(): void;
}

/** Minimal WebGPU command encoder surface. */
export interface MinimalGpuCommandEncoder {
  /** Begin a colour-attachment render pass. */
  beginRenderPass(descriptor: unknown): MinimalGpuRenderPass;
  /** Seal recorded GPU commands into a command buffer. */
  finish(): unknown;
}

/** Minimal WebGPU submission queue surface. */
export interface MinimalGpuQueue {
  /** Upload `data` into `buffer` at byte `offset`. */
  writeBuffer(buffer: MinimalGpuBuffer, offset: number, data: Float32Array): void;
  /** Submit encoded command buffers for GPU execution. */
  submit(commandBuffers: unknown[]): void;
}

/** Minimal WebGPU texture view factory returned by the swapchain texture. */
export interface MinimalGpuSwapchainTexture {
  /** Create a colour-attachment texture view for the current frame. */
  createView(): unknown;
}

/** Minimal WebGPU device surface used for uniform-driven full-screen triangle passes. */
export interface MinimalGpuDevice {
  /** Optional promise resolving when the GPU device is lost. */
  readonly lost?: Promise<unknown>;
  /** Compile a WGSL shader module. */
  createShaderModule(descriptor: { code: string }): unknown;
  /** Allocate a fixed-size GPU uniform buffer. */
  createBuffer(descriptor: { size: number; usage: number }): MinimalGpuBuffer;
  /** Create a bind group layout describing shader bindings. */
  createBindGroupLayout(descriptor: unknown): unknown;
  /** Create a pipeline layout from bind group layouts. */
  createPipelineLayout(descriptor: unknown): unknown;
  /** Create a vertex/fragment render pipeline. */
  createRenderPipeline(descriptor: unknown): unknown;
  /** Bind concrete uniform buffers to a layout. */
  createBindGroup(descriptor: unknown): unknown;
  /** Begin recording GPU commands for one frame. */
  createCommandEncoder(): MinimalGpuCommandEncoder;
  /** Command submission and buffer-upload queue. */
  readonly queue: MinimalGpuQueue;
  /** Destroy the logical GPU device. */
  destroy(): void;
}

/** Minimal WebGPU adapter surface. */
export interface MinimalGpuAdapter {
  /** Request a logical GPU device from this adapter. */
  requestDevice(): Promise<MinimalGpuDevice>;
}

/** Minimal WebGPU navigator entry point. */
export interface MinimalGpuEntry {
  /** Return the preferred swapchain pixel format for this display. */
  getPreferredCanvasFormat(): string;
  /** Request a hardware or fallback WebGPU adapter. */
  requestAdapter(): Promise<MinimalGpuAdapter | null>;
}

/** Minimal WebGPU canvas context surface. */
export interface MinimalGpuCanvasContext {
  /** Bind the canvas swapchain to `device` and `format`. */
  configure(config: { device: MinimalGpuDevice; format: string; alphaMode: string }): void;
  /** Acquire the current swapchain texture for rendering. */
  getCurrentTexture(): MinimalGpuSwapchainTexture;
  /** Detach the canvas swapchain before disposal. */
  unconfigure(): void;
}

/** Stateful zero-allocation-per-frame isoluminant quadrature renderer. */
export interface QuadratureRenderer {
  /** Selected rendering backend. */
  readonly backend: QuadratureBackendKind;
  /** True while the underlying GPU/canvas context remains valid. */
  readonly healthy: boolean;
  /** Render one isoluminant quadrature frame onto the bound canvas. */
  render(params: QuadratureFrameParams): boolean;
  /** Release GPU buffers, shaders, and event listeners. */
  dispose(): void;
}

/** Options for {@link createQuadratureRenderer}. */
export interface CreateQuadratureRendererOptions {
  /** Optional injected WebGPU entry point (defaults to `navigator.gpu`). */
  readonly gpu?: MinimalGpuEntry | null;
  /** Invoked when a GPU context is lost asynchronously. */
  readonly onContextLost?: () => void;
}

const GPU_BUFFER_USAGE_UNIFORM_COPY_DST = 0x40 | 0x08;
const GPU_SHADER_STAGE_FRAGMENT = 0x02;

const WGSL_SHADER = /* wgsl */ `
struct Uniforms {
  params0: vec4<f32>,
  params1: vec4<f32>,
  stops: array<vec4<f32>, 5>,
};
@group(0) @binding(0) var<uniform> u: Uniforms;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  var p = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0)
  );
  var out: VsOut;
  let xy = p[vid];
  out.pos = vec4<f32>(xy, 0.0, 1.0);
  out.uv = xy;
  return out;
}

fn bessel_j0(x: f32) -> f32 {
  let ax = abs(x);
  if (ax < 8.0) {
    let half_sq = -0.25 * ax * ax;
    var term = 1.0;
    var sum = 1.0;
    for (var k: i32 = 1; k <= 12; k = k + 1) {
      let fk = f32(k);
      term = term * half_sq / (fk * fk);
      sum = sum + term;
    }
    return sum;
  }
  let z = 8.0 / ax;
  let y = z * z;
  let xx = ax - 0.78539816;
  let p = 1.0 - 0.00109863 * y + 0.00002735 * y * y;
  let q = -0.01562500 + 0.00014305 * y;
  return sqrt(0.63661977 / ax) * (cos(xx) * p - z * sin(xx) * q);
}

fn lin_to_srgb(c: f32) -> f32 {
  let v = clamp(c, 0.0, 1.0);
  if (v <= 0.0031308) {
    return 12.92 * v;
  }
  return 1.055 * pow(v, 1.0 / 2.4) - 0.055;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let aspect = u.params0.x;
  let angle = u.params0.y;
  let kind = i32(round(u.params0.z));
  let gain = u.params0.w;
  let nx = in.uv.x * aspect;
  let ny = in.uv.y;
  let pi = 3.14159265;
  var cov = 0.0;

  if (kind == 0) {
    let uu = (in.uv.x + 1.0) * 0.5;
    let vv = (ny + 1.0) * 0.5;
    let a = cos(u.params1.x * pi * uu) * cos(u.params1.y * pi * vv);
    let b = cos(u.params1.y * pi * uu) * cos(u.params1.x * pi * vv);
    let mag = abs(a * cos(angle) - b * sin(angle));
    if (mag < ${NODAL_LIMIT}) { cov = (1.0 - mag / ${NODAL_LIMIT}) * gain; }
  } else if (kind == 1) {
    let r = length(vec2<f32>(nx, ny));
    if (r <= ${VIGNETTE_RADIUS}.0) {
      let th = atan2(ny, nx);
      let k = 2.0 * pi * u.params1.x / 343.0;
      let profile = bessel_j0(k * r * 10.0) * exp(-0.015 * u.params1.y * r) * u.params1.z;
      let mag = abs(profile * cos(3.0 * th - angle));
      if (mag < ${NODAL_LIMIT}) { cov = (1.0 - mag / ${NODAL_LIMIT}) * gain; }
    }
  } else if (kind == 2) {
    let r = length(vec2<f32>(nx, ny));
    if (r >= ${SPIRAL_CORE} && r <= ${VIGNETTE_RADIUS}.0) {
      let th = atan2(ny, nx);
      let ann_t = (r - ${SPIRAL_CORE}) / (${VIGNETTE_RADIUS}.0 - ${SPIRAL_CORE});
      let env = sin(pi * ann_t) * (1.0 + 0.35 * cos(u.params1.y * pi * r));
      let mag = abs(env * cos(u.params1.x * th + u.params1.z - angle));
      if (mag < ${NODAL_LIMIT}) { cov = (1.0 - mag / ${NODAL_LIMIT}) * gain; }
    }
  } else if (kind == 3) {
    if (abs(in.uv.x) <= 0.92 && abs(ny) <= 0.92) {
      let val = abs(sin(u.params1.x * acos(clamp(in.uv.x, -1.0, 1.0)) + u.params1.z + angle)
        - sin(u.params1.y * asin(clamp(ny, -1.0, 1.0))));
      if (val < 0.16) { cov = (1.0 - val / 0.16) * gain; }
    }
  } else {
    let target_y = 0.55 * gain * sin(u.params1.x * pi * in.uv.x - angle);
    let dist = abs(ny - target_y);
    if (dist < 0.12) { cov = 1.0 - dist / 0.12; }
  }

  let last_idx = max(1.0, u.params1.w - 1.0);
  let scaled = clamp(cov, 0.0, 1.0) * last_idx;
  let lo = i32(min(last_idx - 1.0, floor(scaled)));
  let frac = scaled - f32(lo);
  let lin = mix(u.stops[lo].xyz, u.stops[lo + 1].xyz, frac);
  return vec4<f32>(lin_to_srgb(lin.x), lin_to_srgb(lin.y), lin_to_srgb(lin.z), 1.0);
}
`;

const GLSL_VS = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  gl_Position = vec4(pos, 0.0, 1.0);
  v_uv = pos;
}
`;

const GLSL_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform vec4 u_vec[7];
out vec4 outColor;

float besselJ0(float x) {
  float ax = abs(x);
  if (ax < 8.0) {
    float halfSq = -0.25 * ax * ax;
    float term = 1.0;
    float sum = 1.0;
    for (int k = 1; k <= 12; k++) {
      float fk = float(k);
      term *= halfSq / (fk * fk);
      sum += term;
    }
    return sum;
  }
  float z = 8.0 / ax;
  float y = z * z;
  float xx = ax - 0.78539816;
  float p = 1.0 - 0.00109863 * y + 0.00002735 * y * y;
  float q = -0.01562500 + 0.00014305 * y;
  return sqrt(0.63661977 / ax) * (cos(xx) * p - z * sin(xx) * q);
}

float linToSrgb(float c) {
  float v = clamp(c, 0.0, 1.0);
  return (v <= 0.0031308) ? (12.92 * v) : (1.055 * pow(v, 1.0 / 2.4) - 0.055);
}

void main() {
  float aspect = u_vec[0].x;
  float angle = u_vec[0].y;
  int kind = int( floor(u_vec[0].z + 0.5) );
  float gain = u_vec[0].w;
  float nx = v_uv.x * aspect;
  float ny = v_uv.y;
  float pi = 3.14159265;
  float cov = 0.0;

  if (kind == 0) {
    float uu = (v_uv.x + 1.0) * 0.5;
    float vv = (ny + 1.0) * 0.5;
    float a = cos(u_vec[1].x * pi * uu) * cos(u_vec[1].y * pi * vv);
    float b = cos(u_vec[1].y * pi * uu) * cos(u_vec[1].x * pi * vv);
    float mag = abs(a * cos(angle) - b * sin(angle));
    if (mag < ${NODAL_LIMIT}) { cov = (1.0 - mag / ${NODAL_LIMIT}) * gain; }
  } else if (kind == 1) {
    float r = length(vec2(nx, ny));
    if (r <= ${VIGNETTE_RADIUS}.0) {
      float th = atan(ny, nx);
      float k = 2.0 * pi * u_vec[1].x / 343.0;
      float profile = besselJ0(k * r * 10.0) * exp(-0.015 * u_vec[1].y * r) * u_vec[1].z;
      float mag = abs(profile * cos(3.0 * th - angle));
      if (mag < ${NODAL_LIMIT}) { cov = (1.0 - mag / ${NODAL_LIMIT}) * gain; }
    }
  } else if (kind == 2) {
    float r = length(vec2(nx, ny));
    if (r >= ${SPIRAL_CORE} && r <= ${VIGNETTE_RADIUS}.0) {
      float th = atan(ny, nx);
      float annT = (r - ${SPIRAL_CORE}) / (${VIGNETTE_RADIUS}.0 - ${SPIRAL_CORE});
      float env = sin(pi * annT) * (1.0 + 0.35 * cos(u_vec[1].y * pi * r));
      float mag = abs(env * cos(u_vec[1].x * th + u_vec[1].z - angle));
      if (mag < ${NODAL_LIMIT}) { cov = (1.0 - mag / ${NODAL_LIMIT}) * gain; }
    }
  } else if (kind == 3) {
    if (abs(v_uv.x) <= 0.92 && abs(ny) <= 0.92) {
      float val = abs(sin(u_vec[1].x * acos(clamp(v_uv.x, -1.0, 1.0)) + u_vec[1].z + angle)
        - sin(u_vec[1].y * asin(clamp(ny, -1.0, 1.0))));
      if (val < 0.16) { cov = (1.0 - val / 0.16) * gain; }
    }
  } else {
    float targetY = 0.55 * gain * sin(u_vec[1].x * pi * v_uv.x - angle);
    float dist = abs(ny - targetY);
    if (dist < 0.12) { cov = 1.0 - dist / 0.12; }
  }

  float lastIdx = max(1.0, u_vec[1].w - 1.0);
  float scaled = clamp(cov, 0.0, 1.0) * lastIdx;
  int lo = int(min(lastIdx - 1.0, floor(scaled)));
  float frac = scaled - float(lo);
  vec3 s0 = u_vec[2 + lo].xyz;
  vec3 s1 = u_vec[3 + lo].xyz;
  vec3 lin = mix(s0, s1, frac);
  outColor = vec4(linToSrgb(lin.x), linToSrgb(lin.y), linToSrgb(lin.z), 1.0);
}
`;

/** Pack frame parameters and linear-light isoluminant stops into a pre-allocated 28-float uniform array. */
export function packQuadratureUniforms(
  out: Float32Array,
  width: number,
  height: number,
  params: QuadratureFrameParams,
): void {
  const aspect = width / height;
  const gain = 0.7 + 0.3 * Math.min(1, Math.max(0, params.liveRms));
  const effectiveCvd =
    params.cvdDeficiency !== undefined ? params.cvdDeficiency : readDocumentCvdPalette();
  const stops = effectiveCvd
    ? cvdIsoluminantPaletteLinear(effectiveCvd)
    : isoluminantPaletteLinear(params.palette);

  let kindIdx = 4;
  let p0 = 0;
  let p1 = 0;
  let p2 = 0;
  const { study } = params;
  switch (study.kind) {
    case "chladni":
      kindIdx = 0;
      p0 = study.m;
      p1 = study.n;
      break;
    case "faraday":
      kindIdx = 1;
      p0 = Math.min(240, Math.max(20, params.livePeakHz ?? study.frequency));
      p1 = study.viscosity;
      p2 = Math.max(0.25, study.amplitude);
      break;
    case "scpn": {
      kindIdx = 2;
      const [sym, radialK] = SACRED_MANDALA_MODES[(study.layer - 1) % SACRED_MANDALA_MODES.length];
      p0 = sym;
      p1 = radialK;
      p2 = study.phase;
      break;
    }
    case "lissajous":
      kindIdx = 3;
      p0 = Math.min(12, Math.max(1, study.freq_x));
      p1 = Math.min(12, Math.max(1, study.freq_y));
      p2 = study.phase;
      break;
    case "oscilloscope":
    case "spectrum": {
      kindIdx = 4;
      const baseHz = resolveStudyDriverHz(study, params.livePeakHz);
      p0 = Math.min(8, Math.max(1.5, Math.log2(1 + baseHz / 25)));
      break;
    }
  }

  out[0] = aspect;
  out[1] = params.angleRad;
  out[2] = kindIdx;
  out[3] = gain;
  out[4] = p0;
  out[5] = p1;
  out[6] = p2;
  out[7] = stops.length;

  const fallbackStop = stops[stops.length - 1];
  for (let i = 0; i < 5; i++) {
    const stop = i < stops.length ? stops[i] : fallbackStop;
    const base = 8 + i * 4;
    out[base] = stop[0];
    out[base + 1] = stop[1];
    out[base + 2] = stop[2];
    out[base + 3] = 1;
  }
}

async function tryCreateWebGpuRenderer(
  canvas: HTMLCanvasElement,
  gpuEntry: MinimalGpuEntry,
  onContextLost?: () => void,
): Promise<QuadratureRenderer | null> {
  const adapter = await gpuEntry.requestAdapter();
  if (!adapter) return null;
  const ctx = canvas.getContext("webgpu") as unknown as MinimalGpuCanvasContext | null;
  if (!ctx) return null;
  const device = await adapter.requestDevice();
  const format = gpuEntry.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: "opaque" });

  const shaderModule = device.createShaderModule({ code: WGSL_SHADER });
  const uniformBuffer = device.createBuffer({
    size: 128,
    usage: GPU_BUFFER_USAGE_UNIFORM_COPY_DST,
  });
  const bindGroupLayout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPU_SHADER_STAGE_FRAGMENT, buffer: { type: "uniform" } }],
  });
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] });
  const pipeline = device.createRenderPipeline({
    layout: pipelineLayout,
    vertex: { module: shaderModule, entryPoint: "vs_main" },
    fragment: { module: shaderModule, entryPoint: "fs_main", targets: [{ format }] },
    primitive: { topology: "triangle-list" },
  });
  const bindGroup = device.createBindGroup({
    layout: bindGroupLayout,
    entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
  });

  const uniforms = new Float32Array(32);
  let healthy = true;
  let disposed = false;
  if (device.lost) {
    void device.lost.then(() => {
      if (!disposed) {
        healthy = false;
        onContextLost?.();
      }
    });
  }

  return {
    backend: "webgpu",
    get healthy() {
      return healthy;
    },
    render(params) {
      if (!healthy) return false;
      packQuadratureUniforms(uniforms, Math.max(1, canvas.width), Math.max(1, canvas.height), params);
      device.queue.writeBuffer(uniformBuffer, 0, uniforms);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: ctx.getCurrentTexture().createView(),
            loadOp: "clear",
            storeOp: "store",
            clearValue: { r: 0.18, g: 0.18, b: 0.18, a: 1 },
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
      return true;
    },
    dispose() {
      disposed = true;
      healthy = false;
      uniformBuffer.destroy();
      ctx.unconfigure();
      device.destroy();
    },
  };
}

function compileGlShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function tryCreateWebGl2Renderer(
  canvas: HTMLCanvasElement,
  onContextLost?: () => void,
): QuadratureRenderer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;

  const vs = compileGlShader(gl, gl.VERTEX_SHADER, GLSL_VS);
  const fs = compileGlShader(gl, gl.FRAGMENT_SHADER, GLSL_FS);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const vao = gl.createVertexArray();
  const uLoc = gl.getUniformLocation(program, "u_vec");
  const uniforms = new Float32Array(28);
  let healthy = true;

  const handleLost = (event: Event) => {
    event.preventDefault();
    healthy = false;
    onContextLost?.();
  };
  canvas.addEventListener("webglcontextlost", handleLost);

  return {
    backend: "webgl2",
    get healthy() {
      return healthy;
    },
    render(params) {
      if (!healthy || gl.isContextLost()) {
        healthy = false;
        return false;
      }
      const w = Math.max(1, canvas.width);
      const h = Math.max(1, canvas.height);
      gl.viewport(0, 0, w, h);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      packQuadratureUniforms(uniforms, w, h, params);
      gl.uniform4fv(uLoc, uniforms);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    dispose() {
      healthy = false;
      canvas.removeEventListener("webglcontextlost", handleLost);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
  };
}

function tryCreateCanvas2dRenderer(canvas: HTMLCanvasElement): QuadratureRenderer | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  let cachedW = 0;
  let cachedH = 0;
  let imageData: ImageData | null = null;
  let cachedPaletteKey: string | null = null;
  let lut = new Uint8Array(0);
  let healthy = true;

  return {
    backend: "canvas2d",
    get healthy() {
      return healthy;
    },
    render(params) {
      if (!healthy) return false;
      const w = Math.max(1, canvas.width);
      const h = Math.max(1, canvas.height);
      if (!imageData || cachedW !== w || cachedH !== h) {
        imageData = ctx.createImageData(w, h);
        cachedW = w;
        cachedH = h;
      }
      const effectiveCvd =
        params.cvdDeficiency !== undefined ? params.cvdDeficiency : readDocumentCvdPalette();
      const paletteKey = `${params.palette}:${effectiveCvd ?? "none"}`;
      if (cachedPaletteKey !== paletteKey) {
        lut = effectiveCvd
          ? buildCvdIsoluminantLutRgba(effectiveCvd)
          : buildIsoluminantLutRgba(params.palette);
        cachedPaletteKey = paletteKey;
      }
      renderQuadratureRgbaInto(imageData.data, w, h, params, lut);
      ctx.putImageData(imageData, 0, 0);
      return true;
    },
    dispose() {
      healthy = false;
      imageData = null;
    },
  };
}

/**
 * Initialise the best available constant-luminance quadrature renderer on `canvas`
 * (`WebGPU` -> `WebGL2` -> `Canvas2D` -> `unavailable`).
 */
export async function createQuadratureRenderer(
  canvas: HTMLCanvasElement,
  options: CreateQuadratureRendererOptions = {},
): Promise<QuadratureRenderer> {
  const navGpu =
    options.gpu !== undefined
      ? options.gpu
      : ((navigator as Navigator & { gpu?: MinimalGpuEntry }).gpu ?? null);

  if (navGpu) {
    try {
      const webgpu = await tryCreateWebGpuRenderer(canvas, navGpu, options.onContextLost);
      if (webgpu) return webgpu;
    } catch {
      // Fall through to WebGL2 / Canvas2D when WebGPU adapter or pipeline setup fails.
    }
  }

  const webgl2 = tryCreateWebGl2Renderer(canvas, options.onContextLost);
  if (webgl2) return webgl2;

  const canvas2d = tryCreateCanvas2dRenderer(canvas);
  if (canvas2d) return canvas2d;

  return {
    backend: "unavailable",
    healthy: false,
    render: () => false,
    dispose: () => undefined,
  };
}
