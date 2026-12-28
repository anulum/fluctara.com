// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Geometry shared by the atlas and the Devices viewer
import { expect, it } from "vitest";
import { rayDepth, surfaceSite } from "./sensory-surface.js";

const front = [1, 0, 0, 1];
const origin = [0, 0, 0];

function mesh(vertices: number[], indices: number[]) {
  return { positions: Float32Array.from(vertices), faces: Uint16Array.from(indices) };
}

function layers(...depths: number[]) {
  const positions = depths.flatMap(z => [0, 0, z, 4, 0, z, 0, 4, z]);
  return mesh(positions, Array.from({ length: positions.length / 3 }, (_, i) => i));
}

it("registers a landmark inside a face, on an edge or at a vertex", () => {
  const skin = layers(2);
  const seed = [1, 1, 2.05];
  const hit = surfaceSite(skin, seed);
  expect(hit).toEqual([1, 1, 2]);
  expect(surfaceSite(skin, seed)).toBe(hit);
  expect(surfaceSite(skin, [4, 4, 2])).toEqual([2, 2, 2]);
  expect(surfaceSite(skin, [-1, -2, 2])).toEqual([0, 0, 2]);
  expect(seed).toEqual([1, 1, 2.05]);
  // A second skin can use the same landmark. The coarse search must still find it.
  expect(surfaceSite(layers(-1), seed)).toEqual([1, 1, -1]);
  expect(surfaceSite(skin, seed)).toBe(hit);
});

it("places and probes a scan face beyond the 16-bit index range", () => {
  // A region shares its backing buffer with earlier parts of the imported scan.
  const last = 65_537;
  const buffer = new Float32Array(9 + (last + 1) * 3);
  const positions = buffer.subarray(9);
  positions.set([0, 0, 7, 4, 0, 7, 0, 4, 7], (last - 2) * 3);
  const scan = { positions, faces: Uint32Array.of(last - 2, last - 1, last) };
  const seed = Float32Array.of(1, 1, 7.01);
  expect(surfaceSite(scan, seed)).toEqual([1, 1, 7]);
  expect(rayDepth(scan, front, origin, 7, 1, 1)).toBe(7);
  expect(rayDepth(scan, front, origin, 6.99, 1, 1)).toBe(-Infinity);
});

it("handles collapsed edges without turning them into obstructions", () => {
  const line = mesh([0, 0, 2, 4, 0, 2], [0, 1, 1]);
  expect(surfaceSite(line, [3, 1, 0])).toEqual([3, 0, 2]);
  expect(rayDepth(line, front, origin, Infinity, 3, 0)).toBe(-Infinity);
  const empty = mesh([], []);
  expect(surfaceSite(empty, origin)).toBeUndefined();
  expect(rayDepth(empty, front, origin, Infinity, 0, 0)).toBe(-Infinity);
});

it("uses the nearest layer across blocks, but can stop at the first marker obstruction", () => {
  const skin = layers(...Array.from({ length: 25 }, (_, i) => i + 1));
  expect(rayDepth(skin, front, origin, Infinity, 1, 1)).toBe(25);
  expect(rayDepth(skin, front, origin, 23.75, 1, 1)).toBe(23);
  expect(rayDepth(skin, front, origin, 0, 1, 1)).toBe(-Infinity);
  expect(rayDepth(skin, front, origin, Infinity, 1, 1, 0.05)).toBe(1);
  expect(rayDepth(skin, front, origin, Infinity, 1, 1, 24)).toBe(25);
  expect(rayDepth(skin, front, origin, Infinity, 1, 1, 26)).toBe(-Infinity);
  expect(surfaceSite(skin, [1, 1, 25.01])).toEqual([1, 1, 25]);
  expect(surfaceSite(skin, [1, 1, 12.5])).toEqual([1, 1, 12]);
});

it("keeps a cut through a sloping triangle in world coordinates when the camera moves", () => {
  // At (1, 1) the face z = x + y is exactly on the cut. A lower cut hides just that hit.
  const face = mesh([0, 0, 0, 4, 0, 4, 0, 4, 4], [0, 1, 2]);
  expect(rayDepth(face, front, [1, 1, 7], 2, 0, 0)).toBe(-5);
  expect(rayDepth(face, front, [1, 1, 7], 1.99, 0, 0)).toBe(-Infinity);
  expect(rayDepth(face, [0, 1, 0, 1], [3, 1, 2], 2, 0, 0)).toBe(2);
  expect(rayDepth(face, [1, 0, 1, 0], [1, -3, 2], 2, 0, 0)).toBe(4);
  expect(rayDepth(face, [-1, 0, 0, 1], origin, 2, -1, 1)).toBe(-2);
});

it("keeps edge hits in either winding and rejects the rest of a triangle's bounding box", () => {
  for (const winding of [[0, 1, 2], [0, 2, 1], [1, 2, 0], [2, 0, 1]]) {
    const face = mesh([0, 0, 3, 4, 0, 3, 0, 4, 3], winding);
    expect(rayDepth(face, front, origin, 3, 2, 2)).toBe(3);
    expect(rayDepth(face, front, origin, 3, 0, 0)).toBe(3);
    expect(rayDepth(face, front, origin, 3, 3, 3)).toBe(-Infinity);
    expect(rayDepth(face, front, origin, 3, -1, 2)).toBe(-Infinity);
    expect(rayDepth(face, front, origin, 3, 1, 5)).toBe(-Infinity);
  }
});

it("looks through a gap between two faces in one block", () => {
  const gap = mesh([
    -4, 0, 3, -1, 0, 3, -1, 4, 3,
    1, 0, 4, 4, 0, 4, 1, 4, 4,
  ], [0, 1, 2, 3, 4, 5]);
  expect(rayDepth(gap, front, origin, Infinity, 0, 1)).toBe(-Infinity);
  expect(rayDepth(gap, front, origin, Infinity, -2, 1)).toBe(3);
  expect(rayDepth(gap, front, origin, Infinity, 2, 1)).toBe(4);
});
