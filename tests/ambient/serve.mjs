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
import { MODULE_INTEGRITY_FILE, moduleIntegrityManifest } from "../../scripts/write-module-integrity.mjs";
import { nativeDelivery } from "./native-http.mjs";
import { HARNESS_MODULES } from "./harness-modules.mjs";

const fixtures = JSON.parse(readFileSync("tests/ambient/native-packets.json", "utf8"));
const native = nativeDelivery(fixtures[0].source);
const modules = HARNESS_MODULES;
const integrity = moduleIntegrityManifest("public", { dev: true });
const worklets = new Map(Object.entries(integrity.immutable).map(([source, path]) => [path, source]));
// Fixed paths, so no part of a request ever reaches the file system call.
const PLAIN_WORKLETS = new Map([
  ["/ambient-worklet.js", "public/ambient-worklet.js"],
  ["/tonal-worklet.js", "public/tonal-worklet.js"],
]);
const server = createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  if (request.url === "/") {
    response.setHeader("Content-Type", "text/html");
    response.end('<title>Ambient PCM verification</title><h1>Ambient PCM verification</h1><script>window.process={env:{NEXT_PUBLIC_API_BASE:location.origin}}</script><script type="module" src="/tests/ambient/browser"></script><script type="module" src="/tests/ambient/browser-controller"></script>');
  } else if (request.url === "/native-reference") {
    response.setHeader("Content-Type", "application/octet-stream");
    response.end(native.pcm);
  } else if (request.url === "/native-release" && request.method === "POST") {
    native.release();
    response.end("released");
  } else if (request.url === "/native-reset" && request.method === "POST") {
    native.reset();
    response.end("reset");
  } else if (request.url === "/native-status") {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(native.requests));
  } else if (request.url === "/plan-capture-worklet.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end(readFileSync("tests/ambient/plan-capture-worklet.js"));
  } else if (request.url === "/capture-worklet.js") {
    response.setHeader("Content-Type", "text/javascript");
    response.end(readFileSync("tests/ambient/capture-worklet.js"));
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
      if (!fixture) { native.accept(input, response); return; }
      response.setHeader("Content-Type", "application/octet-stream");
      response.end(Buffer.from(fixture.packet, "base64"));
    } catch { response.writeHead(422).end(); }
  } else if (request.url === `/${MODULE_INTEGRITY_FILE}`) {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(integrity));
  } else if (worklets.has(request.url)) {
    response.setHeader("Content-Type", "text/javascript");
    response.end(readFileSync(`public${worklets.get(request.url)}`));
  } else if (PLAIN_WORKLETS.has(request.url)) {
    response.setHeader("Content-Type", "text/javascript");
    response.end(readFileSync(PLAIN_WORKLETS.get(request.url)));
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
