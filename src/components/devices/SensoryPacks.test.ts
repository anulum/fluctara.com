// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Concurrent reads of the public anatomical reference packs
// @vitest-environment node
import { readFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const files = new Map(
  ["female", "male", "thorax", "head", "nerves", "body"].map((name) => [
    name, readFileSync("tests/fixtures/sensory/" + name + ".bin"),
  ] as const),
);
const requests: string[] = [];
const server = createServer();
let atlas: typeof import("./sensory-thorax.js");

beforeAll(async () => {
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No local atlas port");
  vi.stubEnv("NEXT_PUBLIC_API_BASE", "http://127.0.0.1:" + address.port);
  atlas = await import("./sensory-thorax.js");
});

beforeEach(() => {
  requests.length = 0;
  server.removeAllListeners("request");
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((done) => server.close(() => done()));
});

// Serve the same packs the viewer verifies and decompresses, with no HTTP reuse.
function serve() {
  server.on("request", (request, reply) => {
    const name = /^\/api\/v1\/catalogue\/anatomy\/([a-z]+)\?v=/.exec(request.url ?? "")?.[1] ?? "";
    const bytes = files.get(name);
    if (!bytes) {
      reply.writeHead(404).end();
      return;
    }
    requests.push(name);
    reply.writeHead(200, { "Cache-Control": "no-store" }).end(bytes);
  });
}

it.each([
  { model: "female", organ: "uterus", layers: 16 },
  { model: "male", organ: "prostate", layers: 15 },
])("shares the $model meshes when a newer structure replaces a pending address", async ({ model, organ, layers }) => {
  serve();
  const cache = new Map();
  const address = "#structure/" + model + "/";
  const first = new AbortController();
  const { signal } = new AbortController();
  const pending = atlas.loadStructure(address + organ, first.signal, cache);
  first.abort();
  const [cancelled, kidneys, selected] = await Promise.all([
    pending,
    atlas.loadStructure(address + "kidneys", signal, cache),
    atlas.loadStructure(address + organ, signal, cache),
  ]);
  expect(cancelled).toBeNull();
  expect(kidneys?.key).toBe("kidneys");
  expect(selected?.key).toBe(organ);
  expect(selected?.geometry).toHaveLength(layers);
  expect(kidneys?.geometry[0] === selected?.geometry[0]).toBe(true);
  const reopened = await atlas.unpackAtlas(true, model, cache);
  expect(reopened[0] === selected?.geometry[0]).toBe(true);
  expect(requests).toEqual([model]);
});

it("opens just the thorax and shares it with a simultaneous whole body read", async () => {
  serve();
  const cache = new Map();
  const [chest, all] = await Promise.all([
    atlas.unpackAtlas(false, "bp3d", cache),
    atlas.unpackAtlas(true, "bp3d", cache),
  ]);
  expect(all).toHaveLength(39);
  expect(chest.length).toBeGreaterThan(0);
  expect(chest.every((mesh, i) => mesh === all[i])).toBe(true);
  expect(requests.sort()).toEqual(["body", "head", "nerves", "thorax"]);
});

it("leaves a closed viewer empty when a download finishes", async () => {
  serve();
  const cache = new Map();
  const first = atlas.unpackAtlas(true, "male", cache);
  cache.clear();
  const next = atlas.unpackAtlas(true, "male", new Map());
  const [old, current] = await Promise.all([first, next]);
  expect(old[0] === current[0]).toBe(false);
  expect(cache.size).toBe(0);
  expect(requests).toEqual(["male", "male"]);
});

it("rejects a different specimen for every reader and lets the next selection retry", async () => {
  let deliveries = 0;
  server.on("request", (_, reply) => {
    deliveries++;
    reply.end(files.get("male"));
  });
  const cache = new Map();
  const read = () => atlas.unpackAtlas(true, "female", cache);
  await Promise.all([
    expect(read()).rejects.toThrow("Atlas unavailable"),
    expect(read()).rejects.toThrow("Atlas unavailable"),
  ]);
  expect(deliveries).toBe(1);
  expect(cache.size).toBe(0);
  server.removeAllListeners("request");
  serve();
  expect(await read()).toHaveLength(16);
  expect(requests).toEqual(["female"]);
});

it("keeps a replacement when a retired download fails later", async () => {
  const cache = new Map();
  const read = () => atlas.unpackAtlas(true, "female", cache);
  const waiting = new Promise<ServerResponse>((accept) => server.once("request", (_, reply) => accept(reply)));
  const first = read();
  const late = await waiting;
  cache.clear();
  serve();
  try {
    const replacement = await read();
    late.writeHead(503).end();
    await expect(first).rejects.toThrow("Atlas unavailable");
    expect((await read())[0] === replacement[0]).toBe(true);
    expect(requests).toEqual(["female"]);
  } finally {
    if (!late.writableEnded) late.end();
  }
});
