// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Loopback-only native wire browser harness
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import ts from "typescript";

const fixtures = JSON.parse(readFileSync("tests/ambient/native-packets.json", "utf8"));
const modules = new Map([
  ["/tests/ambient/browser", "tests/ambient/browser.ts"],
  ...["api", "packet", "contracts", "stream"].map((name) => [`/src/lib/ambient/${name}`, `src/lib/ambient/${name}.ts`]),
  ["/src/lib/api", "src/lib/api.ts"], ["/src/lib/config", "src/lib/config.ts"],
]);
const server = createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  if (request.url === "/") {
    response.setHeader("Content-Type", "text/html");
    response.end('<title>Ambient PCM verification</title><h1>Ambient PCM verification</h1><script>window.process={env:{NEXT_PUBLIC_API_BASE:location.origin}}</script><script type="module" src="/tests/ambient/browser"></script>');
  } else if (request.url === "/fixtures") {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(fixtures.map(({ request, source }) => ({ request, source }))));
  } else if (request.url === "/api/v1/audio/ambient/chunks" && request.method === "POST") {
    let body = "";
    for await (const chunk of request) { body += chunk; if (body.length > 4096) { response.writeHead(413).end(); return; } }
    try {
      const input = JSON.parse(body);
      const fixture = fixtures.find(({ request }) => Object.keys(input).length === Object.keys(request).length &&
        Object.entries(request).every(([key, value]) => input[key] === value));
      if (!fixture) { response.writeHead(422).end(); return; }
      response.setHeader("Content-Type", "application/octet-stream");
      response.end(Buffer.from(fixture.packet, "base64"));
    } catch { response.writeHead(422).end(); }
  } else if (request.url === "/ambient-worklet.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end(readFileSync("public/ambient-worklet.js"));
  } else if (modules.has(request.url)) {
    response.setHeader("Content-Type", "text/javascript");
    response.end(ts.transpileModule(readFileSync(modules.get(request.url), "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText);
  } else response.writeHead(404).end();
});
server.listen(8786, "127.0.0.1", () => console.log("Ambient capture harness: http://127.0.0.1:8786 (10-minute lifetime)"));
const deadline = setTimeout(() => { server.closeAllConnections(); server.close(); }, 600000);
server.on("close", () => clearTimeout(deadline));
