// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — the voice analysis is loaded from a real server
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  clearModuleIntegrityCache,
  expectedImmutableModulePath,
  MODULE_INTEGRITY_PATH,
  MODULE_INTEGRITY_SCHEMA,
} from "@/lib/module-integrity";
import { startVocalBiofeedbackSession, VOCAL_WASM_URL, VOCAL_WORKLET_URL } from "./vocal-biofeedback";

const files = [VOCAL_WORKLET_URL, VOCAL_WASM_URL].map((path) => {
  const bytes = readFileSync(join(process.cwd(), "public", path));
  const digest = createHash("sha256").update(bytes).digest("hex");
  return { path, bytes, digest, url: expectedImmutableModulePath(path, digest) };
});
const manifest = JSON.stringify({
  schema: MODULE_INTEGRITY_SCHEMA,
  build: files[0].digest.slice(0, 16),
  modules: Object.fromEntries(files.map(({ path, digest }) => [path, digest])),
  immutable: Object.fromEntries(files.map(({ path, url }) => [path, url])),
});

let server: Server;
let requests: string[];
/** Status of the answer to the second request for the analysis; the first one checks its digest. */
let second: number;

beforeEach(async () => {
  clearModuleIntegrityCache();
  requests = [];
  server = createServer((request, response) => {
    const url = request.url!;
    requests.push(url);
    const file = files.find((candidate) => candidate.url === url);
    const again = requests.filter((earlier) => earlier === url).length > 1;
    if (url === MODULE_INTEGRITY_PATH) response.end(manifest);
    else if (file) response.writeHead(again ? second : 200).end(file.bytes);
    else response.writeHead(404).end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
});

afterEach(async () => {
  clearModuleIntegrityCache();
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
});

/** Start a session whose files come from the server, and note whether it asked for the microphone. */
async function start(): Promise<{ result: Awaited<ReturnType<typeof startVocalBiofeedbackSession>>; asked: number }> {
  const { port } = server.address() as AddressInfo;
  let asked = 0;
  const result = await startVocalBiofeedbackSession({
    hasAudioWorklet: true,
    navigator: {
      mediaDevices: {
        getUserMedia: () => {
          asked += 1;
          return Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
        },
      },
    },
    fetcher: (url) => fetch(new URL(url, `http://127.0.0.1:${port}`)),
    onTelemetry: () => undefined,
  });
  return { result, asked };
}

it("says what helps when the server stops answering between the check and the start", async () => {
  second = 503;
  expect(await start()).toEqual({
    result: {
      status: "error",
      message: "The voice analysis could not be loaded. The server cannot answer at the moment. Try again in a few minutes.",
    },
    asked: 0,
  });
  expect(requests.filter((url) => url === files[1].url)).toHaveLength(2);
});

it("asks for the microphone only after the checked analysis has been compiled", async () => {
  second = 200;
  const { result, asked } = await start();
  expect(result.status).toBe("error");
  expect(asked).toBe(1);
  expect(requests).toEqual(expect.arrayContaining([MODULE_INTEGRITY_PATH, files[0].url, files[1].url]));
});
