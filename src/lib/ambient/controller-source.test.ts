// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Ambient source revalidation transport custody
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { packetServer } from "../../../tests/ambient/packet-server";
import { controllerHost } from "../../../tests/ambient/controller-host";
import { HANGING_STEP_MS } from "../../../config/test/limits";
import { refusalText } from "../failure-text";

let server: Awaited<ReturnType<typeof packetServer>>;
let host: Awaited<ReturnType<typeof controllerHost>>;
beforeAll(async () => {
  server = await packetServer();
  vi.stubEnv("NEXT_PUBLIC_API_BASE", server.url);
});
afterEach(() => { host?.controller.dispose(); vi.unstubAllGlobals(); });
afterAll(async () => { await server.close(); vi.unstubAllEnvs(); });

async function pausedBed() {
  vi.stubGlobal("crypto", webcrypto);
  const base = server.requests.length;
  host = await controllerHost();
  host.controller.start(server.source, 2, 3, { contextFrame: 256, contentFrame: 0 });
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 2), { timeout: HANGING_STEP_MS });
  server.respond(base);
  server.respond(base + 1);
  await vi.waitFor(() => expect(server.requests.length).toBe(base + 4), { timeout: HANGING_STEP_MS });
  server.respond(base + 2);
  server.respond(base + 3);
  await vi.waitFor(() => expect(host.messages.filter((message) => message.type === "chunk")).toHaveLength(4), { timeout: HANGING_STEP_MS });
  host.render(4096);
  host.context.state = "suspended";
  host.context.dispatchEvent(new Event("statechange"));
}

it("retains exact native PCM and the shared clock through a successful paused revalidation", async () => {
  await pausedBed();
  const base = server.catalogueRequests.length;
  const messages = host.messages.length;
  const chunks = server.requests.length;
  const position = host.context.currentTime;
  const result = host.controller.revalidateSource();
  await vi.waitFor(() => expect(server.catalogueRequests.length).toBe(base + 1), { timeout: HANGING_STEP_MS });
  server.respondCatalogue(base);
  expect(await result).toBe(true);
  expect(host.context.state).toBe("suspended");
  expect(host.context.currentTime).toBe(position);
  expect(host.messages).toHaveLength(messages);
  expect(server.requests).toHaveLength(chunks);
  host.context.state = "running";
  host.context.dispatchEvent(new Event("statechange"));
  expect(host.render(4096)).toEqual(server.pcm.subarray(4096 - 256, 8192 - 256));
  expect(host.states.at(-1)?.state).toBe("playing");
});

it.each(["withdrawn", "superseded"])("silences only the bed when current source is %s", async (lifecycle) => {
  await pausedBed();
  const base = server.catalogueRequests.length;
  const result = host.controller.revalidateSource();
  await vi.waitFor(() => expect(server.catalogueRequests.length).toBe(base + 1), { timeout: HANGING_STEP_MS });
  server.respondCatalogue(base, lifecycle);
  expect(await result).toBe(false);
  expect(host.context.state).toBe("suspended");
  expect(host.states.at(-1)).toMatchObject({ state: "error", reservedBytes: 0 });
  expect(host.states.at(-1)?.message).toContain("no longer active");
  host.context.state = "running";
  host.context.dispatchEvent(new Event("statechange"));
  expect(host.render(4096).subarray(882).every((sample) => sample === 0)).toBe(true);
  expect(host.states.at(-1)?.state).toBe("error");
});

it.each([404, 503])("keeps source errors visible after HTTP %s", async (status) => {
  await pausedBed();
  const base = server.catalogueRequests.length;
  const result = host.controller.revalidateSource();
  await vi.waitFor(() => expect(server.catalogueRequests.length).toBe(base + 1), { timeout: HANGING_STEP_MS });
  server.respondCatalogue(base, "active", status);
  expect(await result).toBe(false);
  expect(host.states.at(-1)?.message).toContain(refusalText(status));
  expect(await host.controller.revalidateSource()).toBe(false);
  expect(server.catalogueRequests).toHaveLength(base + 1);
});

it.each(["stop", "dispose", "replace", "interrupt"])("cancels a pending lookup on %s without a stale error", async (event) => {
  await pausedBed();
  const base = server.catalogueRequests.length;
  const result = host.controller.revalidateSource();
  await vi.waitFor(() => expect(server.catalogueRequests.length).toBe(base + 1), { timeout: HANGING_STEP_MS });
  if (event === "stop") host.controller.stop();
  if (event === "dispose") host.controller.dispose();
  if (event === "replace") host.controller.start(server.source, 3, 4, { contextFrame: 4096, contentFrame: 44100 });
  if (event === "interrupt") {
    host.context.state = "interrupted";
    host.context.dispatchEvent(new Event("statechange"));
  }
  const last = host.states.at(-1);
  expect(await result).toBe(false);
  await vi.waitFor(() => expect(server.catalogueRequests[base].destroyed).toBe(true), { timeout: HANGING_STEP_MS });
  server.respondCatalogue(base, "withdrawn");
  expect(host.states.at(-1)).toBe(last);
  expect(host.states.some((state) => state.state === "error")).toBe(false);
});

it.each([false, true])("preserves newest lookup ownership when stopped=%s", async (stop) => {
  await pausedBed();
  const base = server.catalogueRequests.length;
  const first = host.controller.revalidateSource();
  await vi.waitFor(() => expect(server.catalogueRequests.length).toBe(base + 1), { timeout: HANGING_STEP_MS });
  const second = host.controller.revalidateSource();
  expect(await first).toBe(false);
  await vi.waitFor(() => expect(server.catalogueRequests.length).toBe(base + 2), { timeout: HANGING_STEP_MS });
  await vi.waitFor(() => expect(server.catalogueRequests[base].destroyed).toBe(true), { timeout: HANGING_STEP_MS });
  if (stop) {
    host.controller.stop();
    expect(await second).toBe(false);
    await vi.waitFor(() => expect(server.catalogueRequests[base + 1].destroyed).toBe(true), { timeout: HANGING_STEP_MS });
    expect(host.states.at(-1)?.state).toBe("stopped");
  } else {
    server.respondCatalogue(base + 1);
    expect(await second).toBe(true);
    expect(host.states.at(-1)?.state).toBe("interrupted");
  }
});

it("does not fetch before start, after stop or after disposal", async () => {
  host = await controllerHost();
  const base = server.catalogueRequests.length;
  expect(await host.controller.revalidateSource()).toBe(false);
  host.controller.stop();
  expect(await host.controller.revalidateSource()).toBe(false);
  host.controller.dispose();
  expect(await host.controller.revalidateSource()).toBe(false);
  expect(server.catalogueRequests).toHaveLength(base);
});

it("reports a non-Error transport rejection without leaking its value", async () => {
  await pausedBed();
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject("private transport diagnostic")));
  expect(await host.controller.revalidateSource()).toBe(false);
  expect(host.states.at(-1)?.message).toBe("Ambient source revalidation failed. Select the source again.");
});
