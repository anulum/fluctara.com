// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real refused and silent WebSocket upgrades
import { createServer, type Server } from "node:http";
import type { Duplex } from "node:stream";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let server: Server;
const sockets = new Set<Duplex>();
beforeEach(async () => {
  server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Owned socket fault port unavailable");
  vi.stubEnv("NEXT_PUBLIC_API_BASE", "http://127.0.0.1:" + address.port);
  vi.resetModules();
});
afterEach(async () => {
  for (const socket of sockets) socket.destroy();
  sockets.clear();
  await new Promise<void>((done) => server.close(() => done()));
  vi.unstubAllEnvs();
});
it("rejects a real HTTP-refused socket upgrade rather than inventing an open connection", async () => {
  server.on("upgrade", (_request, socket) => {
    sockets.add(socket);
    socket.end("HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
  });
  const { GeometryStream } = await import("./stream");
  let disconnected = 0;
  await expect(GeometryStream.connect(new AbortController().signal, () => { disconnected += 1; }))
    .rejects.toThrow("could not connect");
  expect(disconnected).toBe(1);
});
it("bounds a real unanswered upgrade and closes its owned transport", async () => {
  server.on("upgrade", (_request, socket) => { sockets.add(socket); });
  const { GeometryStream, COMMAND_TIMEOUT_MS } = await import("./stream");
  const started = performance.now();
  await expect(GeometryStream.connect(new AbortController().signal, () => {})).rejects.toThrow("connection timed out");
  expect(sockets.size).toBe(1);
  expect(performance.now() - started).toBeGreaterThanOrEqual(COMMAND_TIMEOUT_MS - 100);
}, 25_000);
it("uses secure WebSocket transport for an explicitly configured HTTPS API", async () => {
  vi.stubEnv("NEXT_PUBLIC_API_BASE", "https://geometry.fluctara.test/");
  vi.resetModules();
  const { geometryStreamUrl } = await import("./stream");
  expect(geometryStreamUrl()).toBe("wss://geometry.fluctara.test/ws/ssgf");
});
