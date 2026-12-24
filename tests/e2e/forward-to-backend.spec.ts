// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Forwarded requests never share a connection

import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { expect, test } from "@playwright/test";
import { forwardToBackend } from "../forward-to-backend";

test("a forwarded request never reuses a connection that the server may close", async ({ page }) => {
  const used = new Set<Socket>();
  const received: string[] = [];
  // The server drops a connection when a second request arrives on it: the moment in which the
  // backend closes an idle connection, without the wait for that moment.
  const server = createServer(async (request, response) => {
    if (request.url === "/") { response.end("<!doctype html><title>Forwarding</title>"); return; }
    if (used.has(request.socket)) { request.socket.destroy(); return; }
    used.add(request.socket);
    const body = (await request.toArray()).join("");
    received.push(`${request.method} ${request.url} ${request.headers["x-choice"]} ${body}`);
    response.end(String(received.length));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await page.route("**/api/**", async (route) => {
      await route.fulfill({ response: await forwardToBackend(route, origin) });
    });
    await page.goto(origin);
    const answers = await page.evaluate(async () => {
      const seen: string[] = [];
      for (const body of ["first", "second", "third"]) {
        const response = await fetch("/api/readings?page=2", { method: "POST", headers: { "X-Choice": "kept" }, body });
        seen.push(await response.text());
      }
      return seen;
    });
    expect(answers).toEqual(["1", "2", "3"]);
    expect(received).toEqual(["first", "second", "third"].map((body) => `POST /api/readings?page=2 kept ${body}`));
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
