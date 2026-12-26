// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Screen the composited field before it can reach the visible canvas
import { authenticatedJson } from "@/lib/api";
import {
  ISOLUMINANT_TARGET_Y,
  MAX_SAFE_RED_RATIO,
  relativeLuminanceBt709,
  saturatedRedRatio,
  srgbToLinearChannel,
  quadratureAngleRad,
} from "@/lib/cymatics/quadrature-field";
import { screenRgbaFrameSpatialPattern } from "@/lib/cymatics/spatial-pattern";
import {
  createQuadratureRenderer,
  type QuadratureBackendKind,
  type QuadratureRenderer,
} from "@/lib/cymatics/quadrature-renderer";
import {
  SACRED_PATTERNS,
  type SacredGeometryState,
  type SacredModeColors,
  type SacredPattern,
} from "./client";

type Point = { x: number; y: number };
type Geometry =
  | { pattern: "thirteen_fold"; points: (Point & { petal: number })[] }
  | { pattern: "flower_of_life"; circles: { cx: number; cy: number; r: number }[] }
  | { pattern: "torus"; points: (Point & { z: number })[] }
  | { pattern: "metatron_cube"; vertices: Point[] }
  | { pattern: "merkaba"; up_triangle: Point[]; down_triangle: Point[] }
  | {
      pattern: "sri_yantra";
      triangles: { center_angle: number; radius: number; direction: string }[];
    };

const linear = Float64Array.from({ length: 256 }, (_, i) => srgbToLinearChannel(i / 255));
const size = 128;

/** Reject missing pixels, luminance drift, excess red or a failed two-dimensional scan. */
export function admitFrame(frame: ImageData) {
  const { data, width, height } = frame;
  if (width !== size || height !== size) throw new Error("Unexpected image dimensions");
  if (!screenRgbaFrameSpatialPattern(data, width, height, { motion: "oscillating" }).passes)
    throw new Error("Spatial pattern refused");
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [linear[data[i]], linear[data[i + 1]], linear[data[i + 2]]] as const;
    if (
      data[i + 3] !== 255 ||
      Math.abs(relativeLuminanceBt709(rgb) - ISOLUMINANT_TARGET_Y) > 0.005 ||
      saturatedRedRatio(rgb) > MAX_SAFE_RED_RATIO
    )
      throw new Error("Colour outside display bounds");
  }
}

/** Fetch geometry independently of any concurrent change to the server's current pattern. */
export async function geometryFor(pattern: SacredPattern, signal: AbortSignal) {
  const shape = await authenticatedJson<Geometry>(`/api/v1/vibrana/geometry?pattern=${pattern}`, {
    signal,
  });
  return admitGeometry(pattern, shape);
}

/** A mismatched response must never relabel the displayed shape. */
export function admitGeometry(pattern: SacredPattern, shape: Geometry) {
  if (shape.pattern === "thirteen_fold" && shape.points.length !== 13)
    throw new Error("Incomplete polar array");
  if (shape.pattern !== pattern) throw new Error("Unexpected geometry");
  return shape;
}

/** Stroke the polygonal patterns in their catalogue coordinates. */
function polygons(
  ctx: CanvasRenderingContext2D,
  shape: Extract<Geometry, { pattern: "metatron_cube" | "merkaba" | "sri_yantra" }>,
) {
  const polygon = (points: Point[]) => {
    ctx.beginPath();
    for (const p of points) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.stroke();
  };
  switch (shape.pattern) {
    case "metatron_cube":
      ctx.scale(0.5, 0.5);
      for (const [i, p] of shape.vertices.entries())
        for (const q of shape.vertices.slice(i + 1)) polygon([p, q]);
      break;
    case "merkaba":
      polygon(shape.up_triangle);
      polygon(shape.down_triangle);
      break;
    case "sri_yantra":
      for (const triangle of shape.triangles) {
        const offset = triangle.center_angle + (triangle.direction === "up" ? 0 : Math.PI);
        polygon(
          [0, 1, 2].map((i) => ({
            x: triangle.radius * Math.sin(offset + (i * 2 * Math.PI) / 3),
            y: triangle.radius * Math.cos(offset + (i * 2 * Math.PI) / 3),
          })),
        );
      }
      break;
  }
}
/** Use hard coverage at the outline so sRGB antialiasing cannot lower luminance. */
function outline(shape: Geometry, active: readonly number[]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(size / 2, size / 2);
  ctx.scale(52, -52);
  ctx.lineWidth = 0.045;
  switch (shape.pattern) {
    case "thirteen_fold":
      for (const { x, y, petal } of shape.points) {
        ctx.save();
        ctx.rotate(Math.atan2(y, x));
        ctx.beginPath();
        ctx.ellipse(0.56, 0, 0.44, 0.105, 0, 0, Math.PI * 2);
        if (active.includes(petal)) ctx.fill();
        else ctx.stroke();
        ctx.restore();
      }
      break;
    case "flower_of_life":
      for (const { cx, cy, r } of shape.circles) {
        ctx.beginPath();
        ctx.arc(cx / 2, cy / 2, r / 2, 0, 2 * Math.PI);
        ctx.stroke();
      }
      break;
    case "torus":
      for (const { x, y, z } of shape.points)
        ctx.fillRect(x / 3, (y * 0.64 + z * 0.72) / 3, 0.04, 0.04);
      break;
    default:
      polygons(ctx, shape);
  }
  return ctx.getImageData(0, 0, size, size).data;
}

/** Composite API geometry with the private GPU frame. Only admitted pixels are copied out. */
export function composeField(
  source: HTMLCanvasElement,
  renderer: QuadratureRenderer,
  shape: Geometry,
  state: SacredGeometryState,
  colors: SacredModeColors,
) {
  const mask = outline(shape, state.active_petals);
  const scratch = document.createElement("canvas");
  scratch.width = scratch.height = size;
  const ctx = scratch.getContext("2d", { willReadFrequently: true })!;
  const ink = colors.isoluminant_colors.primary;
  const rgb = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16));
  return (seconds: number, hz: number) => {
    const angleRad = quadratureAngleRad({ acousticSeconds: seconds, driverHz: hz * 4 });
    if (
      !renderer.render({
        study: {
          kind: "scpn",
          resolution: size,
          layer: SACRED_PATTERNS.indexOf(shape.pattern) + 1,
          phase: 0,
        },
        palette: "water",
        angleRad,
        livePeakHz: null,
        liveRms: state.field_strength,
      })
    )
      throw new Error("Renderer unavailable");
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(source, 0, 0);
    const frame = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < mask.length; i += 4) if (mask[i + 3] >= 128) frame.data.set(rgb, i);
    admitFrame(frame);
    return frame;
  };
}

/** Own a private GPU surface until the caller releases this presentation.
 * Pending renderer creation and geometry requests are safe to cancel independently.
 */
export function presentGeometry(
  canvas: HTMLCanvasElement,
  state: SacredGeometryState,
  colors: SacredModeColors,
  hz: number,
  backend: (kind: QuadratureBackendKind) => void,
  withheld: (reason: string) => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  const source = document.createElement("canvas");
  source.width = source.height = size;
  let raf = 0;
  const context = canvas.getContext("2d");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const clear = () => {
    controller.abort();
    cancelAnimationFrame(raf);
    context?.clearRect(0, 0, size, size);
  };
  const refuse = () => {
    if (signal.aborted) return;
    clear();
    backend("unavailable");
    withheld("The image was withheld. Check graphics support or choose another preset.");
  };
  const renderer = createQuadratureRenderer(source, { onContextLost: refuse });
  async function prepare() {
    const [created, shape] = await Promise.all([renderer, geometryFor(state.pattern, signal)]);
    signal.throwIfAborted();
    const compose = composeField(source, created, shape, state, colors);
    const start = performance.now();
    const tick = (ms: number) => {
      try {
        const frame = compose(Math.max(0, ms - start) / 1000, hz);
        signal.throwIfAborted();
        context!.putImageData(frame, 0, 0);
        if (state.is_active && !reduced.matches) raf = requestAnimationFrame(tick);
      } catch {
        refuse();
      }
    };
    backend(created.backend);
    tick(start);
  }
  void prepare().catch(refuse);
  return () => {
    clear();
    void renderer.then((created) => created.dispose(), refuse);
  };
}
