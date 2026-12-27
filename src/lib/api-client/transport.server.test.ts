// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The client transport over connections that really break
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { locks } from "node:worker_threads";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Answer = (response: ServerResponse) => void;

const LOGIN = "/api/v1/auth/login";
const LOGOUT = "/api/v1/auth/logout";
const REFRESH = "/api/v1/auth/refresh";

/** Answer completely. */
const json = (status: number, body: object): Answer => (response) => {
  response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
};
/** Close the connection once the request has arrived, without an answer. */
const cut: Answer = (response) => {
  response.socket?.destroy();
};
/** Send the head of a good answer and a part of its body, then close the connection. */
const cutInBody: Answer = (response) => {
  response.writeHead(200, { "Content-Type": "application/json", "Content-Length": "1000" });
  response.write('{"status":', () => response.socket?.destroy());
};

let server: Server;
let port: number;
let client: typeof import("../api");
let session: typeof import("../session-transition");
/** What the server does with the next requests, in this order. */
let answers: Answer[];
let requests: string[];
let transitions: number;
let stopCounting: () => void;

const listen = () => new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
const close = async () => {
  const closed = new Promise((done) => server.close(done));
  server.closeAllConnections();
  await closed;
};

beforeAll(async () => {
  server = createServer((request, response) => {
    request.resume().once("end", () => {
      requests.push(new URL(request.url!, "http://127.0.0.1").pathname);
      answers.shift()!(response);
    });
  });
  port = 0;
  await listen();
  port = (server.address() as AddressInfo).port;
  vi.stubEnv("NEXT_PUBLIC_API_BASE", `http://127.0.0.1:${port}`);
  vi.resetModules();
  client = await import("../api");
  session = await import("../session-transition");
  // jsdom has no Web Locks; these are the ones of Node.
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
});

afterAll(async () => {
  Reflect.deleteProperty(navigator, "locks");
  vi.unstubAllEnvs();
  await close();
});

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fluctara_csrf", "kept-csrf");
  answers = [];
  requests = [];
  transitions = 0;
  stopCounting = session.subscribeSessionChanges(() => { transitions += 1; });
});

afterEach(() => {
  stopCounting();
  expect(answers).toEqual([]);
});

describe("a change of the session over a broken connection", () => {
  it.each([
    ["logout", LOGOUT],
    ["logoutAll", "/api/v1/auth/logout-all"],
    ["login", LOGIN],
  ] as const)("an unanswered %s publishes no transition and keeps the CSRF value", async (operation, path) => {
    answers = [cut];
    const call = operation === "login" ? client.api.login("a@example.test", "password") : client.api[operation]();
    await expect(call).rejects.toMatchObject({ name: "TypeError" });
    expect(requests).toEqual([path]);
    expect(session.sessionEpoch()).toBe("initial");
    expect(transitions).toBe(0);
    expect(client.csrfToken()).toBe("kept-csrf");
  });

  it("a sign-out that found no server is one transition once the server is back", async () => {
    await close();
    await expect(client.api.logout()).rejects.toMatchObject({ name: "TypeError" });
    expect(transitions).toBe(0);
    expect(client.csrfToken()).toBe("kept-csrf");
    await listen();
    answers = [json(200, { status: "logged_out" })];
    await expect(client.api.logout()).resolves.toEqual({ status: "logged_out" });
    expect(requests).toEqual([LOGOUT]);
    expect(transitions).toBe(1);
    expect(JSON.parse(session.sessionEpoch()).kind).toBe("session");
    expect(client.csrfToken()).toBeNull();
  });

  it("a sign-out whose answer breaks off is a transition, because the cookies may be gone, and can be repeated", async () => {
    answers = [cutInBody, json(200, { status: "logged_out" })];
    await expect(client.api.logout()).rejects.toMatchObject({ name: "TypeError" });
    expect(transitions).toBe(1);
    expect(client.csrfToken()).toBe("kept-csrf");
    await expect(client.api.logout()).resolves.toEqual({ status: "logged_out" });
    expect(requests).toEqual([LOGOUT, LOGOUT]);
    expect(transitions).toBe(2);
    expect(client.csrfToken()).toBeNull();
  });

  it("the raw response entry point publishes only after an answer", async () => {
    answers = [cut, json(200, {})];
    await expect(client.authenticatedFetch(LOGOUT, { method: "POST" })).rejects.toMatchObject({ name: "TypeError" });
    expect(transitions).toBe(0);
    expect((await client.authenticatedFetch(LOGOUT, { method: "POST" })).status).toBe(200);
    expect(transitions).toBe(1);
  });
});

describe("a request over a broken connection", () => {
  it.each([
    ["me", "/api/v1/auth/me"],
    ["logoutAll", "/api/v1/auth/logout-all"],
  ] as const)("%s reports the expired session when its refresh gets no answer", async (operation, path) => {
    answers = [json(401, { detail: "Expired session" }), cut];
    await expect(client.api[operation]()).rejects.toMatchObject({ message: "Expired session", status: 401 });
    expect(requests).toEqual([path, REFRESH]);
    expect(client.csrfToken()).toBe("kept-csrf");
  });

  it("sends a refused connection to the caller and does not repeat the request by itself", async () => {
    answers = [cut];
    await expect(client.api.protocols()).rejects.toMatchObject({ name: "TypeError" });
    expect(requests).toHaveLength(1);
  });

  it("refuses a download that breaks off instead of returning the part that arrived", async () => {
    answers = [cutInBody];
    await expect(client.api.downloadPrivacyExport("machine")).rejects.toMatchObject({ name: "TypeError" });
    expect(requests).toEqual(["/api/v1/privacy/sovereignty/export"]);
  });
});
