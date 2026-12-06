// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Same-origin static export and actual API forwarding for action chains

import { createServer, request as forwardRequest } from "node:http";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";
import { createStaticServer } from "../../scripts/static-export-server.mjs";
import { cspManifestGap } from "./serve-neuron-model-runtime.mjs";

const DEFAULT_FE_PORT = 3118;
const DEFAULT_API_PORT = 8818;

/**
 * Create the same-origin static export proxy used by real end-to-end action chains.
 *
 * Serves the production static export (`out/`) with its CSP manifest headers and
 * forwards `/api/*` HTTP requests and `/ws/*` WebSocket upgrades to the disposable
 * backend runtime on `127.0.0.1`.
 *
 * @param options Loopback port settings.
 * @param options.apiPort Loopback port of the disposable backend API runtime.
 * @returns An HTTP server ready to listen on loopback.
 */
export function createChainsProxyServer({ apiPort = DEFAULT_API_PORT } = {}) {
  const staticServer = createStaticServer();
  const server = createServer((request, response) => {
    if (!request.url?.startsWith("/api/")) {
      staticServer.emit("request", request, response);
      return;
    }
    const upstream = forwardRequest(
      {
        hostname: "127.0.0.1",
        port: apiPort,
        path: request.url,
        method: request.method,
        headers: { ...request.headers, host: `127.0.0.1:${apiPort}` },
      },
      (incoming) => {
        response.writeHead(incoming.statusCode ?? 502, incoming.headers);
        incoming.pipe(response);
      },
    );
    upstream.on("error", () => {
      if (!response.headersSent) {
        response.writeHead(502, {
          "Content-Type": "text/plain",
          "Cache-Control": "no-store",
        });
      }
      response.end("Local API unavailable");
    });
    request.on("aborted", () => upstream.destroy());
    response.on("close", () => {
      if (!response.writableEnded) upstream.destroy();
    });
    request.pipe(upstream);
  });

  server.on("upgrade", (request, socket, head) => {
    if (!request.url?.startsWith("/ws/")) return;
    const upstream = connect(apiPort, "127.0.0.1", () => {
      const headers = { ...request.headers, host: `127.0.0.1:${apiPort}` };
      const lines = [`GET ${request.url} HTTP/1.1`];
      for (const [key, value] of Object.entries(headers)) {
        if (value !== undefined) {
          lines.push(`${key}: ${Array.isArray(value) ? value.join(", ") : value}`);
        }
      }
      upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (head.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    const stop = () => {
      socket.destroy();
      upstream.destroy();
    };
    upstream.on("error", stop);
    socket.on("error", stop);
  });

  return server;
}

const isMain =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const gap = cspManifestGap();
  if (gap) {
    process.stderr.write(`${gap}\n`);
    process.exit(1);
  }
  const fePort = Number(process.env.FLUCTARA_CHAINS_FE_PORT ?? DEFAULT_FE_PORT);
  const apiPort = Number(process.env.FLUCTARA_CHAINS_API_PORT ?? DEFAULT_API_PORT);
  const server = createChainsProxyServer({ apiPort });
  process.once("SIGTERM", () => server.close());
  server.listen(fePort, "127.0.0.1", () => {
    process.stdout.write(`Chains browser runtime listening on http://localhost:${fePort}\n`);
  });
}
