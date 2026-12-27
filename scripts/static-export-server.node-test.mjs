// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual static HTTP and CLI compression contract

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { request as httpsRequest } from "node:https";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { MODULE_INTEGRITY_FILE, WASM_ALIAS_DIR, WASM_MODULE } from "./write-module-integrity.mjs";
import { validateLiveCspHeader } from "./generate-csp-hashes.mjs";
import { createStaticServer } from "./static-export-server.mjs";

const root = resolve("out");
const policy = JSON.parse(readFileSync("config/web-baseline.json", "utf8"));
async function serve(t, options) {
  const server = createStaticServer(options);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((done) => server.close(done)));
  return server.address().port;
}
function get(port, path, headers = {}, method = "GET") {
  return new Promise((accept, reject) => {
    const outgoing = request({ hostname: "127.0.0.1", port, path, method, headers }, (incoming) => {
      const chunks = [];
      incoming.on("data", (chunk) => chunks.push(chunk));
      incoming.on("end", () => accept({ status: incoming.statusCode, headers: incoming.headers, body: Buffer.concat(chunks) }));
    });
    outgoing.on("error", reject); outgoing.end();
  });
}

test("serves actual export, gzip negotiation, HEAD, caching and byte identity", async (t) => {
  const port = await serve(t);
  for (const path of ["/", "/ssgf", "/ssgf/", "/sw.js", "/manifest.webmanifest", "/icon-fluctara.svg"]) {
    const plain = await get(port, path);
    const zipped = await get(port, path, { "Accept-Encoding": "br, gzip;q=0.5" });
    assert.equal(plain.status, 200);
    for (const [name, value] of Object.entries(policy.securityHeaders)) {
      if (name === "Content-Security-Policy") {
        const htmlBody = plain.headers["content-type"]?.startsWith("text/html") ? plain.body.toString("utf8") : null;
        assert.deepEqual(validateLiveCspHeader(plain.headers["content-security-policy"], value, htmlBody), []);
      } else {
        assert.equal(plain.headers[name.toLowerCase()], value);
      }
    }
    if (plain.body.length >= 1024) {
      assert.equal(zipped.headers["content-encoding"], "gzip");
      assert.deepEqual(gunzipSync(zipped.body), plain.body);
      assert.ok(zipped.body.length < plain.body.length);
      assert.equal(zipped.headers.vary, "Accept-Encoding");
      assert.equal(plain.headers.vary, "Accept-Encoding");
      assert.equal(zipped.headers["content-length"], undefined);
    } else assert.deepEqual(zipped.body, plain.body);
    for (const encoding of ["gzip;q=0", "gzip;q=0.000", "br", "gzip;q=2", "gzip;q=invalid"]) {
      const refused = await get(port, path, { "Accept-Encoding": encoding });
      assert.equal(refused.headers["content-encoding"], undefined);
      assert.deepEqual(refused.body, plain.body);
    }
    const head = await get(port, path, { "Accept-Encoding": "gzip" }, "HEAD");
    assert.equal(head.status, 200); assert.equal(head.body.length, 0);
    assert.equal(head.headers["content-encoding"], zipped.headers["content-encoding"]);
  }
  const html = readFileSync(join(root, "ssgf.html"), "utf8");
  const asset = html.match(/src="([^"]+\.js)"/)[1];
  const js = await get(port, asset, { "Accept-Encoding": "GZIP;q=1.0" });
  assert.equal(js.headers["cache-control"], policy.cacheControl.immutableAssets);
  assert.deepEqual(gunzipSync(js.body), readFileSync(join(root, asset)));
  const sw = await get(port, "/sw.js");
  assert.equal(sw.headers["service-worker-allowed"], "/");
  assert.equal(sw.headers["cache-control"], policy.cacheControl.serviceWorker);
  const font = html.match(/href="([^"]+\.woff2)"/)[1];
  const media = await get(port, font, { "Accept-Encoding": "gzip" });
  assert.equal(media.headers["content-encoding"], undefined);
  assert.deepEqual(media.body, readFileSync(join(root, font)));
});

test("serves one exported WASM binary at its immutable and revalidating legacy routes", async (t) => {
  const port = await serve(t);
  const logical = `/${WASM_MODULE}`;
  const manifest = await get(port, `/${MODULE_INTEGRITY_FILE}`);
  assert.equal(manifest.headers["cache-control"], policy.cacheControl.html);
  const hashedPath = JSON.parse(manifest.body.toString()).immutable[logical];
  const [hashed, legacy, marker] = await Promise.all([
    get(port, hashedPath),
    get(port, logical),
    get(port, `/${WASM_ALIAS_DIR}/${hashedPath.split("/").at(-1)}`),
  ]);
  assert.equal(legacy.status, 200);
  assert.equal(legacy.headers["cache-control"], policy.cacheControl.html);
  assert.equal(legacy.headers["content-type"], "application/wasm");
  assert.deepEqual(legacy.body, hashed.body);
  assert.equal(hashed.headers["cache-control"], policy.cacheControl.immutableAssets);
  assert.equal(marker.status, 404);
});

test("resolves directory routes and rejects malformed or escaping requests over HTTP", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "fluctara-static-http-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  mkdirSync(join(directory, "nested"));
  mkdirSync(join(directory, "directory.bin"));
  writeFileSync(join(directory, "nested", "index.html"), "<h1>Nested public route</h1>");
  writeFileSync(join(directory, "opaque.bin"), Buffer.from([0, 1, 2]));
  const port = await serve(t, { root: directory, policy });
  assert.equal((await get(port, `/${WASM_MODULE}`)).status, 404);
  assert.equal((await get(port, "/nested/")).body.toString(), "<h1>Nested public route</h1>");
  const opaque = await get(port, "/opaque.bin");
  assert.equal(opaque.headers["content-type"], "application/octet-stream");
  for (const path of ["/missing", "/nested.bin", "/directory.bin", "/%00", "/..%2Fopaque.bin", "/.csp-manifest.json", "/.csp-headers.caddy"]) {
    const result = await get(port, path);
    assert.equal(result.status, 404);
    assert.equal(result.headers["cache-control"], "no-store");
    assert.equal(result.body.toString(), "Not found");
  }
  for (const path of ["/%", "http://["]) {
    const result = await get(port, path);
    assert.equal(result.status, 400);
    assert.equal(result.headers["cache-control"], "no-store");
  }
  const relativePort = await serve(t, { root: "out" });
  assert.equal((await get(relativePort, "/ssgf")).status, 200);
  const filesystemRootPort = await serve(t, { root: "/" });
  assert.equal((await get(filesystemRootPort, join(directory, "opaque.bin"))).status, 200);
});

/** Reserve a loopback port and stop the CLI even if startup fails. */
async function startCli(t, args) {
  const reservation = createStaticServer();
  reservation.listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((done) => reservation.close(done));
  const child = spawn(process.execPath, ["scripts/static-export-server.mjs", "--port", String(port), ...args], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  const exited = once(child, "exit");
  t.after(async () => { child.kill("SIGTERM"); await exited; });
  const [message] = await Promise.race([
    once(child.stdout, "data", { signal: AbortSignal.timeout(600_000) }),
    exited.then(([code]) => { throw new Error(`Export server exited during startup (${code})`); }),
  ]);
  return { port, message };
}

test("CLI rejects invalid options and serves the actual export from explicit options", async (t) => {
  for (const args of [["--unknown"], ["--port", "0"], ["--port", "65536"], ["--port", "NaN"], ["--https", "--host", "0.0.0.0"]]) {
    const result = spawnSync(process.execPath, ["scripts/static-export-server.mjs", ...args], { encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Unknown option|--port must be an integer|--https is restricted/);
  }
  const { port } = await startCli(t, ["--host", "127.0.0.1", "--root", root]);
  const result = await get(port, "/ssgf", { "Accept-Encoding": "gzip" });
  assert.deepEqual(gunzipSync(result.body), readFileSync(join(root, "ssgf.html")));
});

test("the HTTPS CLI serves the same exported login page on loopback", async (t) => {
  const { port, message } = await startCli(t, ["--https"]);
  assert.match(message.toString(), /listening on https:/);
  const req = httpsRequest({ hostname: "127.0.0.1", port, path: "/login", rejectUnauthorized: false });
  req.end();
  const [response] = await once(req, "response");
  assert.equal(response.statusCode, 200);
  assert.equal(response.socket.encrypted, true);
  assert.ok(response.socket.getPeerCertificate().subjectaltname.includes("IP Address:127.0.0.1"));
  const chunks = [];
  for await (const chunk of response) chunks.push(chunk);
  assert.deepEqual(Buffer.concat(chunks), readFileSync(join(root, "login.html")));
});
