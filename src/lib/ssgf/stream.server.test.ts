// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — SSGF stream tests with a socket that really opens
// @vitest-environment node
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { Duplex } from "node:stream";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// jsdom replaces the event classes that the WebSocket of Node dispatches, so an open socket needs Node itself.
let server: Server;
let owned: Duplex | undefined;
beforeEach(async () => {
  server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Owned socket port unavailable");
  vi.stubEnv("NEXT_PUBLIC_API_BASE", "http://127.0.0.1:" + address.port);
  vi.resetModules();
});
afterEach(async () => {
  owned?.destroy();
  await new Promise<void>((done) => server.close(() => done()));
  vi.unstubAllEnvs();
});

it.each([
  ["membership_required", 402, "The SSGF workspace is part of the Pro plan."],
  ["membership_unavailable", 503, "The membership could not be confirmed."],
])("keeps the reason %s that the server gives before any command", async (code, status, message) => {
  server.on("upgrade", (request, socket) => {
    owned = socket;
    const accept = createHash("sha1").update(`${request.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const refusal = Buffer.from(JSON.stringify({ type: "error", code, msg: "From the server." }));
    socket.write(Buffer.concat([Buffer.from([0x81, refusal.length]), refusal]));
  });
  const { GeometryStream } = await import("./stream");
  let disconnected!: (reason: Error) => void;
  const ended = new Promise<Error>((done) => { disconnected = done; });
  const stream = await GeometryStream.connect(new AbortController().signal, disconnected);
  await expect(ended).resolves.toMatchObject({ name: "RefusedRequestError", status, message });
  await expect(stream.audio(new AbortController().signal)).rejects.toMatchObject({ name: "RefusedRequestError", status, message });
});
