// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated /ws/cymatics spectrum client with HTTP fallback
import { API_BASE } from "../config";
import { sessionEpoch } from "../session-transition";
import { study } from "./admission";
import { cymaticsApi, spectrumPeak } from "./client";
import type { Study } from "./contracts";

/** Same-origin cookie-authenticated `/ws/cymatics` URL. The token stays in the cookie. */
export function cymaticsSocketUrl(): string {
  const base = API_BASE || window.location.origin;
  return `${base.replace(/^http/, "ws")}/ws/cymatics`;
}

/**
 * Live spectrum peaks over `/ws/cymatics`.
 * A failed or timed-out socket falls back to HTTP `cymaticsApi.peak`. After the first socket failure
 * this client stays on HTTP, so a blocked socket costs one timeout rather than one per observation.
 */
export class CymaticsStreamClient {
  private ws: WebSocket | null = null;
  private closed = false;
  private socketUnavailable = false;
  private readonly wsTimeoutMs: number;

  constructor(options: { wsTimeoutMs?: number } = {}) {
    this.wsTimeoutMs = options.wsTimeoutMs ?? 2500;
  }

  /** Close the socket. Later peaks are refused. */
  close(): void {
    this.closed = true;
    const sock = this.ws;
    this.ws = null;
    if (sock) {
      sock.close();
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
    }
  }

  private openSocket(signal: AbortSignal): Promise<WebSocket> {
    if (this.closed) return Promise.reject(new Error("Cymatics stream closed"));
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return Promise.resolve(this.ws);
    if (typeof WebSocket === "undefined") return Promise.reject(new Error("WebSocket unavailable"));
    return new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(cymaticsSocketUrl());
      this.ws = ws;
      let settled = false;
      const done = (cb: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        cb();
      };
      const fail = (reason: string) => done(() => {
        if (this.ws === ws) this.ws = null;
        ws.close();
        reject(new Error(reason));
      });
      const timer = setTimeout(() => fail("Cymatics WebSocket open timeout"), this.wsTimeoutMs);
      const onAbort = () => fail("Aborted");
      signal.addEventListener("abort", onAbort, { once: true });
      ws.onopen = () => done(() => resolve(ws));
      ws.onerror = () => fail("Cymatics WebSocket connection failed");
      ws.onclose = () => fail("Cymatics WebSocket closed before open");
    });
  }

  private querySpectrum(
    ws: WebSocket,
    admitted: Extract<Study, { kind: "spectrum" }>,
    signal: AbortSignal,
  ): Promise<unknown> {
    return new Promise<unknown>((resolve, reject) => {
      let settled = false;
      const done = (cb: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        ws.onmessage = null;
        signal.removeEventListener("abort", onAbort);
        cb();
      };
      const timer = setTimeout(
        () => done(() => reject(new Error("Cymatics WebSocket response timeout"))),
        this.wsTimeoutMs,
      );
      const onAbort = () => done(() => reject(new Error("Aborted")));
      signal.addEventListener("abort", onAbort, { once: true });
      ws.onmessage = (ev: MessageEvent) => {
        done(() => {
          let parsed: unknown;
          try {
            parsed = JSON.parse(String(ev.data));
          } catch {
            reject(new Error("Cymatics stream sent a frame that is not JSON"));
            return;
          }
          if (parsed === null || typeof parsed !== "object") {
            reject(new Error("Cymatics stream sent a frame that is not an object"));
          } else if ((parsed as Record<string, unknown>).type === "error") {
            reject(new Error("Cymatics stream returned error"));
          } else {
            resolve(parsed);
          }
        });
      };
      ws.onerror = () => done(() => reject(new Error("Cymatics WebSocket fault")));
      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        done(() => reject(new Error("Cymatics WebSocket closed")));
      };
      ws.send(JSON.stringify({
        action: "spectrum",
        signal: admitted.signal,
        frequencies: null,
        sample_rate: admitted.sample_rate,
      }));
    });
  }

  /** Spectrum peak over the socket, or HTTP when the socket does not answer. */
  async peak(value: Extract<Study, { kind: "spectrum" }>, signal: AbortSignal): Promise<number | null> {
    const epoch = sessionEpoch();
    signal.throwIfAborted();
    const admitted = study(value);
    if (admitted.kind !== "spectrum" || admitted.signal === null) {
      throw new Error("Playing audio requires supplied PCM");
    }
    if (this.socketUnavailable) return cymaticsApi.peak(admitted, signal);
    try {
      const ws = await this.openSocket(signal);
      const payload = await this.querySpectrum(ws, admitted, signal);
      signal.throwIfAborted();
      if (sessionEpoch() !== epoch) throw new Error("Session changed during cymatics stream");
      return spectrumPeak(payload, admitted);
    } catch (error) {
      signal.throwIfAborted();
      if (this.closed) throw error;
      if (sessionEpoch() !== epoch) throw new Error("Session changed during cymatics stream");
      this.socketUnavailable = true;
      const sock = this.ws;
      this.ws = null;
      sock?.close();
      return cymaticsApi.peak(admitted, signal);
    }
  }
}
