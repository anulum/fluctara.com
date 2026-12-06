// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Same-origin local static export and actual API forwarding

import { existsSync } from "node:fs";
import { createServer, request as forwardRequest } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createStaticServer } from "../../scripts/static-export-server.mjs";

/**
 * Explain a missing CSP manifest, or return null when the export can be served.
 *
 * `next build` alone skips `postbuild`, so the manifest is absent. The static
 * server then sends the baseline CSP, which blocks the inline flight scripts.
 * React reports error 412, "Connection closed", and hydration never finishes.
 *
 * @param root Export directory. Defaults to `./out`.
 * @returns The refusal text, or null when `.csp-manifest.json` is present.
 */
export function cspManifestGap(root = join(process.cwd(), "out")) {
  if (existsSync(join(root, ".csp-manifest.json"))) return null;
  return "out/.csp-manifest.json is missing. pnpm build runs postbuild, which writes it. next build alone does not. Without the manifest the baseline CSP blocks the inline flight scripts and React reports error 412 (Connection closed).";
}

const staticServer = createStaticServer();
const server = createServer((request, response) => {
  if (!request.url?.startsWith("/api/")) {
    staticServer.emit("request", request, response);
    return;
  }
  const upstream = forwardRequest({
    hostname: "127.0.0.1", port: 8817, path: request.url, method: request.method,
    headers: { ...request.headers, host: "127.0.0.1:8817" },
  }, (incoming) => {
    response.writeHead(incoming.statusCode ?? 502, incoming.headers);
    incoming.pipe(response);
  });
  upstream.on("error", () => {
    if (!response.headersSent) response.writeHead(502, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
    response.end("Local API unavailable");
  });
  request.on("aborted", () => upstream.destroy());
  response.on("close", () => { if (!response.writableEnded) upstream.destroy(); });
  request.pipe(upstream);
});
server.on("upgrade", (request, socket, head) => {
  if (!request.url?.startsWith("/ws/cymatics")) return;
  const upstream = connect(8817, "127.0.0.1", () => {
    const headers = { ...request.headers, host: "127.0.0.1:8817" };
    const lines = [`GET ${request.url} HTTP/1.1`];
    for (const [key, value] of Object.entries(headers)) {
      if (value !== undefined) lines.push(`${key}: ${Array.isArray(value) ? value.join(", ") : value}`);
    }
    upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
    if (head.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  const stop = () => { socket.destroy(); upstream.destroy(); };
  upstream.on("error", stop);
  socket.on("error", stop);
});
const isMain = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const gap = cspManifestGap();
  if (gap) {
    process.stderr.write(`${gap}\n`);
    process.exit(1);
  }
  server.listen(3117, "127.0.0.1", () => process.stdout.write("Model browser runtime listening on http://127.0.0.1:3117\n"));
}
