// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — /ws/cymatics client, including the HTTP fallback
import { afterEach, describe, expect, it, vi } from "vitest";
import * as sessions from "../session-transition";
import { cymaticsApi } from "./client";
import { MODEL_VERSION } from "./contracts";
import { CymaticsStreamClient, cymaticsSocketUrl } from "./ws-client";
import { HANGING_STEP_MS } from "../../../config/test/limits";

const frame = { kind: "spectrum" as const, signal: [0, 0.2], frequencies: null, sample_rate: 8 };

function spectrumBody(peak: number | null) {
  return {
    type: "spectrum", source: "supplied_signal", sample_rate: 8, model_version: MODEL_VERSION,
    implementation: "python-numpy", frequency_bins: [0, 4],
    magnitude_db: peak === null ? [-240, -240] : [0, -240],
    peak_frequency: peak, peak_magnitude_db: peak === null ? -240 : 0,
  };
}

class FakeSocket {
  static instances: FakeSocket[] = [];
  static OPEN = 1;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  sent: string[] = [];
  url: string;
  constructor(url: string) { this.url = url; FakeSocket.instances.push(this); }
  send(data: string) { this.sent.push(data); }
  close() { this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = FakeSocket.OPEN; this.onopen?.(); }
  receive(data: unknown) { this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent); }
  receiveRaw(data: string) { this.onmessage?.({ data } as MessageEvent); }
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); FakeSocket.instances = []; });

describe("CymaticsStreamClient", () => {
  it("builds a same-origin socket url without a token", () => {
    expect(cymaticsSocketUrl()).toBe(`${location.origin.replace(/^http/, "ws")}/ws/cymatics`);
    expect(cymaticsSocketUrl()).not.toContain("token=");
  });

  it("returns the socket peak and reuses the open socket", async () => {
    vi.stubGlobal("WebSocket", FakeSocket);
    const client = new CymaticsStreamClient();
    const pending = client.peak(frame, new AbortController().signal);
    const socket = FakeSocket.instances[0];
    socket.open();
    await vi.waitFor(() => expect(socket.sent).toHaveLength(1), { timeout: HANGING_STEP_MS });
    socket.receive(spectrumBody(0));
    socket.onerror?.();
    await expect(pending).resolves.toBe(0);
    const again = client.peak(frame, new AbortController().signal);
    expect(FakeSocket.instances).toHaveLength(1);
    await vi.waitFor(() => expect(socket.sent).toHaveLength(2), { timeout: HANGING_STEP_MS });
    socket.receive(spectrumBody(null));
    await expect(again).resolves.toBeNull();
    client.close();
    await expect(client.peak(frame, new AbortController().signal)).rejects.toThrow("closed");
  });

  it("falls back to HTTP when the socket fails, times out, or returns an error", async () => {
    vi.stubGlobal("WebSocket", FakeSocket);
    const http = vi.spyOn(cymaticsApi, "peak").mockResolvedValue(440);
    const failed = new CymaticsStreamClient({ wsTimeoutMs: 20 });
    const pending = failed.peak(frame, new AbortController().signal);
    FakeSocket.instances[0].onerror?.();
    await expect(pending).resolves.toBe(440);
    const timed = new CymaticsStreamClient({ wsTimeoutMs: 20 });
    const waiting = timed.peak(frame, new AbortController().signal);
    FakeSocket.instances.at(-1)!.open();
    await expect(waiting).resolves.toBe(440);
    const errored = new CymaticsStreamClient();
    const bad = errored.peak(frame, new AbortController().signal);
    const socket = FakeSocket.instances.at(-1)!;
    socket.open();
    await vi.waitFor(() => expect(socket.sent).toHaveLength(1), { timeout: HANGING_STEP_MS });
    socket.receive({ type: "error", msg: "no" });
    await expect(bad).resolves.toBe(440);
    expect(http).toHaveBeenCalledTimes(3);
    const dropped = new CymaticsStreamClient();
    const lost = dropped.peak(frame, new AbortController().signal);
    const live = FakeSocket.instances.at(-1)!;
    live.open();
    await vi.waitFor(() => expect(live.sent).toHaveLength(1), { timeout: HANGING_STEP_MS });
    live.onclose?.();
    await expect(lost).resolves.toBe(440);
    const faulted = new CymaticsStreamClient();
    const fault = faulted.peak(frame, new AbortController().signal);
    const open = FakeSocket.instances.at(-1)!;
    open.open();
    await vi.waitFor(() => expect(open.sent).toHaveLength(1), { timeout: HANGING_STEP_MS });
    open.onerror?.();
    await expect(fault).resolves.toBe(440);
    vi.stubGlobal("WebSocket", undefined);
    await expect(new CymaticsStreamClient().peak(frame, new AbortController().signal)).resolves.toBe(440);
    failed.close(); timed.close(); errored.close(); dropped.close(); faulted.close();
  });

  it("falls back to HTTP when a frame is not JSON or not an object, instead of waiting forever", async () => {
    vi.stubGlobal("WebSocket", FakeSocket);
    const http = vi.spyOn(cymaticsApi, "peak").mockResolvedValue(220);
    for (const raw of ["{not json", "3", "null", "\"text\""]) {
      const client = new CymaticsStreamClient({ wsTimeoutMs: 5000 });
      const pending = client.peak(frame, new AbortController().signal);
      const socket = FakeSocket.instances.at(-1)!;
      socket.open();
      await vi.waitFor(() => expect(socket.sent).toHaveLength(1), { timeout: HANGING_STEP_MS });
      socket.receiveRaw(raw);
      await expect(pending).resolves.toBe(220);
      client.close();
    }
    expect(http).toHaveBeenCalledTimes(4);
  });

  it("stays on HTTP after a socket failure, so a blocked socket costs one timeout, not one per observation", async () => {
    vi.stubGlobal("WebSocket", FakeSocket);
    const http = vi.spyOn(cymaticsApi, "peak").mockResolvedValue(330);
    const client = new CymaticsStreamClient({ wsTimeoutMs: 20 });
    const first = client.peak(frame, new AbortController().signal);
    expect(FakeSocket.instances).toHaveLength(1);
    await expect(first).resolves.toBe(330);
    await expect(client.peak(frame, new AbortController().signal)).resolves.toBe(330);
    await expect(client.peak(frame, new AbortController().signal)).resolves.toBe(330);
    expect(FakeSocket.instances).toHaveLength(1);
    expect(http).toHaveBeenCalledTimes(3);
    const answered = new CymaticsStreamClient({ wsTimeoutMs: 20 });
    const pending = answered.peak(frame, new AbortController().signal);
    const open = FakeSocket.instances.at(-1)!;
    open.open();
    await expect(pending).resolves.toBe(330);
    expect(open.readyState).toBe(3);
    await expect(answered.peak(frame, new AbortController().signal)).resolves.toBe(330);
    expect(FakeSocket.instances).toHaveLength(2);
    client.close(); answered.close();
  });

  it("refuses a missing signal, an abort, and a closed socket before open", async () => {
    vi.stubGlobal("WebSocket", FakeSocket);
    const client = new CymaticsStreamClient();
    await expect(client.peak({ ...frame, signal: null, frequencies: [1] }, new AbortController().signal)).rejects.toThrow("supplied PCM");
    const controller = new AbortController();
    const pending = client.peak(frame, controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow(/abort/i);
    vi.stubGlobal("WebSocket", FakeSocket);
    const http = vi.spyOn(cymaticsApi, "peak").mockResolvedValue(7);
    await expect(new CymaticsStreamClient({ wsTimeoutMs: 20 }).peak(frame, new AbortController().signal)).resolves.toBe(7);
    const opening = new CymaticsStreamClient().peak(frame, new AbortController().signal);
    FakeSocket.instances.at(-1)!.close();
    await expect(opening).resolves.toBe(7);
    expect(http).toHaveBeenCalled();
    let epoch = "a";
    vi.spyOn(sessions, "sessionEpoch").mockImplementation(() => epoch);
    vi.stubGlobal("WebSocket", FakeSocket);
    const changed = new CymaticsStreamClient();
    const moving = changed.peak(frame, new AbortController().signal);
    const socket = FakeSocket.instances.at(-1)!;
    socket.open();
    await vi.waitFor(() => expect(socket.sent).toHaveLength(1), { timeout: HANGING_STEP_MS });
    epoch = "b";
    socket.receive(spectrumBody(0));
    await expect(moving).rejects.toThrow("Session changed");
    const hanging = new CymaticsStreamClient({ wsTimeoutMs: 200 });
    const stuck = hanging.peak(frame, new AbortController().signal);
    const held = FakeSocket.instances.at(-1)!;
    held.open();
    await vi.waitFor(() => expect(held.sent).toHaveLength(1), { timeout: HANGING_STEP_MS });
    hanging.close();
    await expect(stuck).rejects.toThrow(/closed|timeout/);
    const duringOpen = new CymaticsStreamClient();
    const early = duringOpen.peak(frame, new AbortController().signal);
    duringOpen.close();
    await expect(early).rejects.toThrow(/closed/);
    const queryController = new AbortController();
    const querying = new CymaticsStreamClient({ wsTimeoutMs: 500 }).peak(frame, queryController.signal);
    const queried = FakeSocket.instances.at(-1)!;
    queried.open();
    await vi.waitFor(() => expect(queried.sent).toHaveLength(1), { timeout: HANGING_STEP_MS });
    queryController.abort();
    await expect(querying).rejects.toThrow(/abort/i);
    FakeSocket.instances[0].close();
    client.close();
  });
});
