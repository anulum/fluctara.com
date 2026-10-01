// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Same-origin local static export and actual API forwarding

import { createServer, request as forwardRequest } from "node:http";
import { createStaticServer } from "../../scripts/static-export-server.mjs";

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
server.listen(3117, "127.0.0.1", () => process.stdout.write("Model browser runtime listening on http://127.0.0.1:3117\n"));
