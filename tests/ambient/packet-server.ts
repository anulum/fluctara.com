// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native PCM interval HTTP test server
import { createServer } from "node:http";
import type { ServerResponse } from "node:http";
import { createHash } from "node:crypto";
import type { AmbientRequest } from "../../src/lib/ambient/contracts";
import { validateAmbientRequest } from "../../src/lib/ambient/contracts";
import { nativeStreamChunks } from "./stream-fixtures";
import { nativePackets } from "./fixtures";

/** Serve exact subintervals of native PCM; response scheduling is test-owned. */
export async function packetServer() {
  const chunks = await nativeStreamChunks();
  const pcm = new Float32Array(chunks.length * 2 * 44100);
  for (const chunk of chunks) pcm.set(chunk.pcm, chunk.header.start_frame);
  const requests: { request: AmbientRequest; response: ServerResponse }[] = [];
  const catalogueRequests: ServerResponse[] = [];
  const source = nativePackets[0].source;
  const server = createServer(async (incoming, response) => {
    try {
      if (incoming.method === "GET" && incoming.url === `/api/v1/audio/soundscape-library/${source.source_id}/versions/${source.source_version}`) {
        catalogueRequests.push(response);
        return;
      }
      if (incoming.method !== "POST" || incoming.url !== "/api/v1/audio/ambient/chunks") {
        response.writeHead(404).end(); return;
      }
      let body = "";
      for await (const part of incoming) {
        body += part;
        if (body.length > 4096) { response.writeHead(413).end(); return; }
      }
      const request: AmbientRequest = JSON.parse(body);
      validateAmbientRequest(request);
      requests.push({ request, response });
    } catch { response.writeHead(422).end(); }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No loopback server address");
  return {
    url: `http://127.0.0.1:${address.port}`, requests, catalogueRequests, source, pcm,
    respondCatalogue(index: number, lifecycle = "active", status = 200) {
      catalogueRequests[index].writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify({
        schema_version: "fluctara.soundscape-library.v1", lifecycle, source_class: "procedural_synthetic",
        source_id: source.source_id, version: source.source_version, kind: source.kind,
        seed: Number(source.seed), generator_algorithm: source.generator_version,
        approved_use_window_seconds: source.approved_use_window_seconds,
      }));
    },
    respond(index: number) {
      const { request, response } = requests[index];
      const end = request.start_frame + request.frame_count;
      if (end > pcm.length || request.source_id !== source.source_id || request.source_version !== source.source_version || request.sample_rate_hz !== 44100) {
        throw new Error("Requested interval is outside actual native fixture coverage");
      }
      const payload = Buffer.from(pcm.slice(request.start_frame, end).buffer);
      const header = Buffer.from(JSON.stringify({ ...request, ...source, schema_version: "fluctara.ambient-chunk.v1",
        channels: 1, encoding: "f32le", pcm_sha256: createHash("sha256").update(payload).digest("hex") }));
      const prefix = Buffer.alloc(4);
      prefix.writeUInt32LE(header.length);
      response.writeHead(200, { "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store" });
      response.end(Buffer.concat([prefix, header, payload]));
    },
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    },
  };
}
