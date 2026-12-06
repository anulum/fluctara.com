// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the audio capacity and retained render panel
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioResources } from "./AudioResources";

// The panel runs with the real audio resource client. Only the HTTP transport is
// replaced, by a stub that answers with the server's documented JSON contract,
// honours abort signals like a browser and can hold a response open.

type Row = {
  operation_id: string;
  status: "reserved" | "started" | "succeeded" | "released";
  state: "queued" | "waiting" | "running" | "completed" | "released";
  queued_ahead: number | null;
  failure: { status: number; detail: string } | null;
};

interface Held {
  release: (response: Response) => void;
}

const ids = {
  queued: "1".repeat(32), next: "2".repeat(32), waiting: "3".repeat(32), running: "4".repeat(32),
  completed: "5".repeat(32), failed: "6".repeat(32), ended: "7".repeat(32), more: "8".repeat(32),
};

function row(operation_id: string, status: Row["status"], state: Row["state"], extra: Partial<Row> = {}): Row {
  return { operation_id, status, state, queued_ahead: null, failure: null, ...extra };
}

const allStates: Row[] = [
  row(ids.queued, "reserved", "queued", { queued_ahead: 2 }),
  row(ids.next, "reserved", "queued", { queued_ahead: 0 }),
  row(ids.waiting, "reserved", "waiting"),
  row(ids.running, "started", "running"),
  row(ids.completed, "succeeded", "completed"),
  row(ids.failed, "released", "released", { failure: { status: 503, detail: "Generative model is not configured" } }),
  row(ids.ended, "released", "released"),
];

/** Capacity projection that satisfies the client's consistency checks. */
function capacity(reserved: number, running: number, completed: number, window: number | null = 1_000) {
  return {
    scope: "technical-audio-operations.v1", tier: "FREE", limit: 100,
    remaining: 100 - reserved - running - completed, reserved, running, completed,
    window_start: window, resets_at: window === null ? null : window + 86_400,
  };
}

/** In-memory stand-in for the audio resource routes of one account. */
class ResourceServer {
  usage: Response | (() => Response) = Response.json(capacity(3, 1, 1));
  pages = new Map<string, () => Response>([["", () => Response.json({ operations: allStates, next_cursor: null })]]);
  results = new Map<string, () => Response>();
  reconcile = new Map<string, () => Response>();
  hold: RegExp | null = null;
  held: Held[] = [];
  requests: { url: string; method: string; owner: string | undefined; signal: AbortSignal }[] = [];

  readonly fetch = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const signal = init.signal as AbortSignal;
    const headers = init.headers as Record<string, string>;
    this.requests.push({ url, method: init.method ?? "GET", owner: headers["X-Fluctara-Account-ID"], signal });
    return new Promise<Response>((resolve, reject) => {
      if (signal.aborted) return reject(signal.reason);
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      if (this.hold?.test(url)) {
        this.held.push({ release: resolve });
        return;
      }
      resolve(this.answer(url));
    });
  });

  answer(url: string): Response {
    const path = new URL(url, window.location.origin).pathname.replace("/api/v1/audio/", "");
    if (path === "usage") return typeof this.usage === "function" ? this.usage() : this.usage.clone();
    if (path === "operations") return (this.pages.get(new URL(url, window.location.origin).searchParams.get("after") ?? "") ?? notFound)();
    const [, id, action] = path.split("/");
    if (action === "result") return (this.results.get(id) ?? notFound)();
    if (action === "reconcile") return (this.reconcile.get(id) ?? notFound)();
    return notFound();
  }

  count(fragment: string): number {
    return this.requests.filter(request => request.url.includes(fragment)).length;
  }
}

function notFound(): Response {
  return Response.json({ detail: "Not found" }, { status: 404 });
}

function refused(status: number, detail: string): () => Response {
  return () => Response.json({ detail }, { status });
}

let server: ResourceServer;

beforeEach(() => {
  server = new ResourceServer();
  vi.stubGlobal("fetch", server.fetch);
  URL.createObjectURL = vi.fn(() => "blob:retained");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function panel() {
  return within(screen.getByRole("region", { name: "Render capacity and results" }));
}

async function renderedRows(owner = "owner-a") {
  const view = render(<AudioResources owner={owner} />);
  await screen.findByText(/renders available in this 24-hour window/);
  return view;
}

function rowFor(id: string): HTMLElement {
  return screen.getByText(`Render ${id.slice(0, 8)}`, { exact: false }).closest("li") as HTMLElement;
}

describe("AudioResources", () => {
  it("shows capacity, the window reset and every retained render state with its actions", async () => {
    await renderedRows();
    expect(panel().getByText("95 of 100 renders available in this 24-hour window.")).toHaveAttribute("role", "status");
    const summary = panel().getByText(/in progress/);
    expect(summary).toHaveTextContent(`4 in progress · 1 completed. Resets ${new Date(87_400_000).toLocaleString()}.`);
    expect(summary).toHaveTextContent("Rendering does not use a listening start.");
    const expected: [string, string, string[]][] = [
      [ids.queued, "Queued · 2 ahead", []],
      [ids.next, "Queued · next", []],
      [ids.waiting, "Waiting to be resubmitted", ["Recover interrupted render"]],
      [ids.running, "Rendering or awaiting confirmation", ["Check result", "Recover interrupted render"]],
      [ids.completed, "Ready", ["Download result"]],
      [ids.failed, "Ended without a result: Generative model is not configured", []],
      [ids.ended, "Ended without a result", []],
    ];
    for (const [id, label, actions] of expected) {
      const item = rowFor(id);
      expect(item.querySelector("span")).toHaveTextContent(`Render ${id.slice(0, 8)} · ${label}`);
      expect(within(item).queryAllByRole("button").map(button => button.textContent)).toEqual(actions);
    }
    expect(server.requests.every(request => request.owner === "owner-a")).toBe(true);
  });

  it("explains an unused window and an empty result list", async () => {
    server.usage = Response.json(capacity(0, 0, 0, null));
    server.pages.set("", () => Response.json({ operations: [], next_cursor: null }));
    await renderedRows();
    expect(panel().getByText(/in progress/)).toHaveTextContent("0 in progress · 0 completed. Your next render starts the window.");
    expect(panel().getByText("No render results yet.")).toBeInTheDocument();
  });

  it("keeps each half usable when the other is unavailable, then recovers on Refresh", async () => {
    server.usage = () => Response.json({ detail: "Audio capacity clock is unavailable" }, { status: 503 });
    render(<AudioResources owner="owner-a" />);
    expect(await panel().findByText("Render capacity is unavailable. Refresh to try again.")).toHaveAttribute("role", "status");
    expect(rowFor(ids.completed)).toBeInTheDocument();
    expect(panel().queryByText(/in progress/)).not.toBeInTheDocument();

    server.usage = Response.json(capacity(3, 1, 1));
    server.pages.set("", refused(503, "Audio result custody is unavailable"));
    fireEvent.click(panel().getByRole("button", { name: "Refresh" }));
    expect(await panel().findByRole("alert")).toHaveTextContent("Saved render results are unavailable. Refresh to try again.");
    expect(panel().getByText("95 of 100 renders available in this 24-hour window.")).toBeInTheDocument();
    expect(panel().queryAllByRole("listitem")).toHaveLength(0);

    server.pages.set("", () => Response.json({ operations: allStates, next_cursor: null }));
    fireEvent.click(panel().getByRole("button", { name: "Refresh" }));
    await vi.waitFor(() => expect(panel().queryByRole("alert")).not.toBeInTheDocument());
    expect(panel().getAllByRole("listitem")).toHaveLength(allStates.length);
  });

  it("refreshes only for generation events of this account", async () => {
    await renderedRows();
    const before = server.count("/usage");
    act(() => {
      window.dispatchEvent(new Event("fluctara-audio-operations-changed"));
      window.dispatchEvent(new CustomEvent("fluctara-audio-operations-changed", { detail: { owner: "owner-b" } }));
      window.dispatchEvent(new CustomEvent("fluctara-audio-operations-changed", { detail: null }));
    });
    expect(server.count("/usage")).toBe(before);
    act(() => {
      window.dispatchEvent(new CustomEvent("fluctara-audio-operations-changed", { detail: { owner: "owner-a" } }));
    });
    await vi.waitFor(() => expect(server.count("/usage")).toBe(before + 1));
  });

  it("discards an older refresh that a newer one replaced", async () => {
    await renderedRows();
    server.hold = /\/usage$/;
    fireEvent.click(panel().getByRole("button", { name: "Refresh" }));
    const replaced = server.requests.at(-2);
    server.hold = null;
    server.usage = Response.json(capacity(0, 0, 5));
    fireEvent.click(panel().getByRole("button", { name: "Refresh" }));
    expect(await panel().findByText("95 of 100 renders available in this 24-hour window.")).toBeInTheDocument();
    await vi.waitFor(() => expect(panel().getByText(/in progress/)).toHaveTextContent("0 in progress · 5 completed."));
    expect(replaced?.signal.aborted).toBe(true);
    expect(panel().queryByText(/unavailable/)).not.toBeInTheDocument();
  });

  it.each([
    ["completed", ids.completed, "Download result", "audio/wav", "wav"],
    ["running", ids.running, "Check result", "application/zip", "zip"],
  ])("retrieves a %s result as a file without rendering again", async (_state, id, action, type, extension) => {
    server.results.set(id, () => new Response("RIFF", { headers: { "Content-Type": type } }));
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download);
    });
    await renderedRows();
    const usageReads = server.count("/usage");
    fireEvent.click(within(rowFor(id)).getByRole("button", { name: action }));
    await vi.waitFor(() => expect([clicked, panel().queryByRole("alert")?.textContent]).toEqual([[`audio-render-${id}.${extension}`], undefined]));
    expect(document.querySelector("a[download]")).toBeNull();
    await vi.waitFor(() => expect(server.count("/usage")).toBe(usageReads + 1));
    await vi.waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:retained"), { timeout: 3_000 });
    expect(server.count("/audio/binaural")).toBe(0);
  });

  it("disables every action while a retrieval runs and reports its refusal", async () => {
    server.hold = /\/result$/;
    await renderedRows();
    fireEvent.click(within(rowFor(ids.running)).getByRole("button", { name: "Check result" }));
    expect(await within(rowFor(ids.running)).findByRole("button", { name: "Retrieving…" })).toBeDisabled();
    expect(within(rowFor(ids.completed)).getByRole("button", { name: "Download result" })).toBeDisabled();
    expect(within(rowFor(ids.waiting)).getByRole("button", { name: "Recover interrupted render" })).toBeDisabled();
    act(() => server.held[0].release(Response.json({ detail: "Resource work has no confirmed result yet" }, { status: 409 })));
    expect(await panel().findByRole("alert")).toHaveTextContent("Resource work has no confirmed result yet");
    expect(within(rowFor(ids.running)).getByRole("button", { name: "Check result" })).toBeEnabled();
    expect(within(rowFor(ids.waiting)).getByRole("button", { name: "Recover interrupted render" })).toBeEnabled();
  });

  it.each([
    ["retrieval", ids.completed, "Download result", "result", "Result could not be downloaded."],
    ["recovery", ids.waiting, "Recover interrupted render", "reconcile", "Render recovery is unavailable."],
  ])("names a %s whose response stream failed without an error object", async (_name, id, action, route, message) => {
    const broken = () => new Response(new ReadableStream({ pull(controller) { controller.error("connection reset"); } }), {
      headers: { "Content-Type": "application/json" },
    });
    (route === "result" ? server.results : server.reconcile).set(id, broken);
    await renderedRows();
    fireEvent.click(within(rowFor(id)).getByRole("button", { name: action }));
    expect(await panel().findByRole("alert")).toHaveTextContent(message);
  });

  it.each([
    ["released", row(ids.waiting, "released", "released"), "The interrupted render ended without a result. Its reservation has been released."],
    ["completed", row(ids.waiting, "succeeded", "completed"), "Your original result is ready to download."],
    ["unfinished", row(ids.waiting, "reserved", "queued", { queued_ahead: 0 }), "The render is still unfinished. Check again later."],
  ])("explains a %s recovery outcome and refreshes capacity", async (_name, outcome, message) => {
    server.reconcile.set(ids.waiting, () => Response.json(outcome));
    await renderedRows();
    const usageReads = server.count("/usage");
    fireEvent.click(within(rowFor(ids.waiting)).getByRole("button", { name: "Recover interrupted render" }));
    expect(await panel().findByText(message)).toHaveAttribute("role", "status");
    expect(server.count("/usage")).toBe(usageReads + 1);
    expect(server.requests.find(request => request.url.endsWith("/reconcile"))?.method).toBe("POST");
  });

  it("disables actions during recovery and reports its refusal", async () => {
    server.hold = /\/reconcile$/;
    await renderedRows();
    fireEvent.click(within(rowFor(ids.running)).getByRole("button", { name: "Recover interrupted render" }));
    expect(await within(rowFor(ids.running)).findByRole("button", { name: "Recovering…" })).toBeDisabled();
    expect(within(rowFor(ids.completed)).getByRole("button", { name: "Download result" })).toBeDisabled();
    act(() => server.held[0].release(Response.json({ detail: "Resource work has no confirmed result yet" }, { status: 409, headers: { "Retry-After": "2" } })));
    expect(await panel().findByRole("alert")).toHaveTextContent("Resource work has no confirmed result yet");
    expect(within(rowFor(ids.running)).getByRole("button", { name: "Recover interrupted render" })).toBeEnabled();
  });

  it("loads further pages without duplicating rows and reports a failed page", async () => {
    server.pages.set("", () => Response.json({ operations: allStates.slice(0, 2), next_cursor: ids.next }));
    server.pages.set(ids.next, () => Response.json({ operations: [allStates[1], row(ids.more, "succeeded", "completed")], next_cursor: ids.more }));
    server.pages.set(ids.more, refused(503, "Audio result custody is unavailable"));
    await renderedRows();
    fireEvent.click(panel().getByRole("button", { name: "Load more" }));
    await vi.waitFor(() => expect(panel().getAllByRole("listitem")).toHaveLength(3));
    expect(panel().getAllByText(`Render ${ids.next.slice(0, 8)}`, { exact: false })).toHaveLength(1);
    fireEvent.click(panel().getByRole("button", { name: "Load more" }));
    expect(await panel().findByRole("alert")).toHaveTextContent("More results could not be loaded.");
    expect(panel().getByRole("button", { name: "Load more" })).toBeEnabled();
    expect(panel().getAllByRole("listitem")).toHaveLength(3);
  });

  it("ignores a further page answered after Refresh replaced the list", async () => {
    server.pages.set("", () => Response.json({ operations: allStates.slice(0, 2), next_cursor: ids.next }));
    server.pages.set(ids.next, () => Response.json({ operations: [row(ids.more, "succeeded", "completed")], next_cursor: null }));
    await renderedRows();
    server.hold = /after=2{32}/;
    fireEvent.click(panel().getByRole("button", { name: "Load more" }));
    await vi.waitFor(() => expect(server.held).toHaveLength(1));
    expect(panel().getByRole("button", { name: "Load more" })).toBeDisabled();
    const page = server.answer(server.requests.at(-1)?.url ?? "");
    act(() => {
      server.held[0].release(page);
      fireEvent.click(panel().getByRole("button", { name: "Refresh" }));
    });
    await vi.waitFor(() => expect(panel().getByRole("button", { name: "Load more" })).toBeEnabled());
    expect(panel().getAllByRole("listitem")).toHaveLength(2);
    expect(panel().queryByRole("alert")).not.toBeInTheDocument();
  });

  it("aborts outstanding reads and actions when the account panel unmounts", async () => {
    server.hold = /\/(result|reconcile)$/;
    const view = await renderedRows();
    fireEvent.click(within(rowFor(ids.running)).getByRole("button", { name: "Check result" }));
    await vi.waitFor(() => expect(server.held).toHaveLength(1));
    view.unmount();
    const result = server.requests.find(request => request.url.endsWith("/result"));
    expect(result?.signal.aborted).toBe(true);

    server.held = [];
    const recovery = await renderedRows();
    fireEvent.click(within(rowFor(ids.waiting)).getByRole("button", { name: "Recover interrupted render" }));
    await vi.waitFor(() => expect(server.held).toHaveLength(1));
    recovery.unmount();
    expect(server.requests.find(request => request.url.endsWith("/reconcile"))?.signal.aborted).toBe(true);
  });

  it("aborts a further page and the list read when the panel unmounts", async () => {
    server.pages.set("", () => Response.json({ operations: allStates.slice(0, 2), next_cursor: ids.next }));
    await renderedRows();
    server.hold = /after=2{32}/;
    fireEvent.click(panel().getByRole("button", { name: "Load more" }));
    await vi.waitFor(() => expect(server.held).toHaveLength(1));
    cleanup();
    expect(server.requests.at(-1)?.signal.aborted).toBe(true);
  });

  it("starts over with the new account's data when the owner changes", async () => {
    const view = await renderedRows("owner-a");
    server.usage = Response.json(capacity(0, 0, 0, null));
    server.pages.set("", () => Response.json({ operations: [], next_cursor: null }));
    view.rerender(<AudioResources owner="owner-b" />);
    expect(await panel().findByText("No render results yet.")).toBeInTheDocument();
    expect(server.requests.at(-1)?.owner).toBe("owner-b");
    expect(server.requests.filter(request => request.owner === "owner-a").every(request => request.signal.aborted || request.url.includes("/audio/"))).toBe(true);
  });

  it("ignores same-tick duplicate clicks across pagination, retrieval, and recovery", async () => {
    server.pages.set("", () => Response.json({ operations: allStates, next_cursor: ids.next }));
    server.pages.set(ids.next, () => Response.json({ operations: [row(ids.more, "succeeded", "completed")], next_cursor: null }));
    server.results.set(ids.running, () => new Response("RIFF", { headers: { "Content-Type": "audio/wav" } }));
    server.reconcile.set(ids.waiting, () => Response.json(row(ids.waiting, "released", "released")));
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await renderedRows();

    // Same-tick double-click on Load more triggers only one page fetch.
    server.hold = /after=2{32}/;
    const moreBtn = panel().getByRole("button", { name: "Load more" });
    act(() => { moreBtn.click(); moreBtn.click(); });
    await vi.waitFor(() => expect(server.held).toHaveLength(1));
    expect(server.count(`after=${ids.next}`)).toBe(1);
    act(() => server.held.shift()?.release(server.answer(server.requests.at(-1)?.url ?? "")));
    await vi.waitFor(() => expect(panel().queryByRole("button", { name: "Load more" })).not.toBeInTheDocument());

    // Same-tick double-click on retrieval plus cross-click on recovery triggers only one /result.
    server.hold = /\/result$/;
    const checkBtn = within(rowFor(ids.running)).getByRole("button", { name: "Check result" });
    const recoverBtn = within(rowFor(ids.waiting)).getByRole("button", { name: "Recover interrupted render" });
    act(() => { checkBtn.click(); checkBtn.click(); recoverBtn.click(); });
    await vi.waitFor(() => expect(server.held).toHaveLength(1));
    expect(server.count("/result")).toBe(1);
    expect(server.count("/reconcile")).toBe(0);
    act(() => server.held.shift()?.release(new Response("RIFF", { headers: { "Content-Type": "audio/wav" } })));
    await vi.waitFor(() => expect(within(rowFor(ids.running)).getByRole("button", { name: "Check result" })).toBeEnabled());

    // Same-tick double-click on recovery plus cross-click on retrieval triggers only one /reconcile.
    server.hold = /\/reconcile$/;
    const checkBtn2 = within(rowFor(ids.running)).getByRole("button", { name: "Check result" });
    const recoverBtn2 = within(rowFor(ids.waiting)).getByRole("button", { name: "Recover interrupted render" });
    act(() => { recoverBtn2.click(); recoverBtn2.click(); checkBtn2.click(); });
    await vi.waitFor(() => expect(server.held).toHaveLength(1));
    expect(server.count("/reconcile")).toBe(1);
    expect(server.count("/result")).toBe(1);
    act(() => server.held.shift()?.release(Response.json(row(ids.waiting, "released", "released"))));
    await vi.waitFor(() => expect(panel().getByText(/reservation has been released/)).toBeInTheDocument());
    clickSpy.mockRestore();
  });
});
