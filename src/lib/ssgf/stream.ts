// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Connection-owned native geometry client

import { RefusedRequestError } from "../api-client/transport";
import { API_BASE } from "../config";
import { initCommand, outerCycles, parseAudio, parseLog, parseRun, parseState, responseRecord,
  type AudioMapping, type GeometryRun, type GeometryState, type Preferences, type StepLog } from "./contracts";

/** Wall-clock bound for connection establishment and each complete command receipt. */
export const COMMAND_TIMEOUT_MS = 15_000;
type Action = "init" | "step" | "audio" | "reset";
interface Pending {
  action: Action;
  count: number;
  logs: StepLog[];
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  cleanup: () => void;
}

/** The refusal of a connection whose account lacks the plan or whose plan is unknown, otherwise null. */
function membershipRefusal(row: Record<string, unknown>): RefusedRequestError | null {
  if (row.type !== "error") return null;
  if (row.code === "membership_required") return new RefusedRequestError("The SSGF workspace is part of the Pro plan.", 402);
  if (row.code === "membership_unavailable") return new RefusedRequestError("The membership could not be confirmed.", 503);
  return null;
}

/** Cookie-authenticated URL; neither access tokens nor account identifiers enter it. */
export function geometryStreamUrl(): string {
  const url = new URL("/", API_BASE || window.location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return `${url.origin}/ws/ssgf`;
}

/** One explicit connection owns one transient engine and serialises its commands. */
export class GeometryStream {
  private pending: Pending | null = null;
  private closed = false;
  private refusal: RefusedRequestError | null = null;

  private constructor(private readonly socket: WebSocket, private readonly onDisconnect: (reason: Error) => void) {
    socket.onmessage = (event: MessageEvent) => {
      try { this.receive(JSON.parse(String(event.data)) as unknown); }
      catch { this.fail(new Error("Invalid SSGF stream response.")); }
    };
    socket.onerror = () => this.fail(new Error("SSGF stream connection failed."));
    socket.onclose = () => this.fail(new Error("SSGF stream disconnected."));
  }

  /** Open one real cookie-authenticated connection, with no initialisation or autoplay; `onDisconnect` gets the reason of its end. */
  static connect(signal: AbortSignal, onDisconnect: (reason: Error) => void): Promise<GeometryStream> {
    if (signal.aborted) return Promise.reject(new DOMException("Cancelled", "AbortError"));
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(geometryStreamUrl());
      const stream = new GeometryStream(socket, onDisconnect);
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        socket.removeEventListener("open", opened);
        socket.removeEventListener("close", refused);
        socket.removeEventListener("error", refused);
      };
      const stop = (error: Error) => {
        cleanup(); stream.fail(error); reject(error);
      };
      const opened = () => {
        cleanup(); resolve(stream);
      };
      const refused = () => stop(new Error("SSGF stream could not connect."));
      const abort = () => stop(new DOMException("Cancelled", "AbortError"));
      const timer = setTimeout(() => stop(new Error("SSGF stream connection timed out.")), COMMAND_TIMEOUT_MS);
      socket.addEventListener("open", opened);
      socket.addEventListener("close", refused);
      socket.addEventListener("error", refused);
      signal.addEventListener("abort", abort, { once: true });
    });
  }

  /** Explicitly initialise this connection's engine and admit its atomic snapshot. */
  initialise(controls: Preferences, signal: AbortSignal): Promise<GeometryState> {
    return this.execute<GeometryState>("init", initCommand(controls), 0, signal);
  }

  /** Wait for every native log and the matching step_complete frame before success. */
  step(count: number, signal: AbortSignal): Promise<GeometryRun> {
    const admitted = outerCycles(count);
    return this.execute<GeometryRun>("step", JSON.stringify({ action: "step", n_outer: admitted }), admitted, signal);
  }

  /** Read this connection's native audio intent without emitting sound. */
  audio(signal: AbortSignal): Promise<AudioMapping> {
    return this.execute<AudioMapping>("audio", '{"action":"audio"}', 0, signal);
  }

  /** Discard this connection's geometry; it must be explicitly initialised again. */
  reset(signal: AbortSignal): Promise<void> {
    return this.execute<void>("reset", '{"action":"reset"}', 0, signal);
  }

  /** Close only this client's socket, rejecting its pending command once. */
  close(): void {
    this.fail(new Error("SSGF stream disconnected."));
  }

  private execute<T>(action: Action, body: string, count: number, signal: AbortSignal): Promise<T> {
    if (signal.aborted) return Promise.reject(new DOMException("Cancelled", "AbortError"));
    if (this.refusal) return Promise.reject(this.refusal);
    if (this.closed || this.socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("SSGF stream is disconnected."));
    if (this.pending) return Promise.reject(new Error("SSGF stream command is still pending."));
    return new Promise<T>((resolve, reject) => {
      const abort = () => this.fail(new DOMException("Cancelled", "AbortError"));
      const timer = setTimeout(() => this.fail(new Error("SSGF stream command timed out; reconnect and initialise.")), COMMAND_TIMEOUT_MS);
      this.pending = { action, count, logs: [], resolve: (value) => resolve(value as T), reject,
        cleanup: () => { clearTimeout(timer); signal.removeEventListener("abort", abort); } };
      signal.addEventListener("abort", abort, { once: true });
      this.socket.send(body);
    });
  }

  private receive(value: unknown): void {
    const row = responseRecord(value), pending = this.pending;
    // The server decides on the plan when the connection opens, so this can come before any command.
    this.refusal = membershipRefusal(row);
    if (this.refusal) { this.fail(this.refusal); return; }
    if (!pending) throw new Error("Unsolicited SSGF frame.");
    if (row.type === "error") { this.refuse(pending, row.code); return; }
    if (pending.action === "init" && row.type === "initialized") {
      const state = parseState(row);
      if (state.step_count !== 0) throw new Error("SSGF initialisation has existing cycles.");
      this.finish(pending, state);
    } else if (pending.action === "reset" && row.type === "reset") {
      this.finish(pending, undefined);
    } else if (pending.action === "audio" && row.type === "audio_mapping") {
      this.finish(pending, parseAudio(row.data));
    } else if (pending.action === "step" && row.type === "ssgf_step_log") {
      if (pending.logs.length >= pending.count) throw new Error("SSGF batch exceeds requested cycles.");
      pending.logs.push(parseLog(row.data));
    } else if (pending.action === "step" && row.type === "step_complete") {
      if (row.steps !== pending.count) throw new Error("SSGF completion count does not match.");
      this.finish(pending, parseRun({ logs: pending.logs, audio_mapping: row.audio_mapping }, pending.count));
    } else throw new Error("Mismatched SSGF frame.");
  }

  /** Reject the pending command with the sentence for the code of its refusal. */
  private refuse(pending: Pending, code: unknown): void {
    const messages: Record<string, string> = {
      native_unavailable: "SSGF compiled engine is unavailable.", not_initialized: "SSGF stream is not initialised.",
      session_limit: "SSGF session limit reached; initialise or reset before further steps.",
      invalid_init: "Invalid SSGF initialisation parameters.", invalid_step: "Invalid SSGF outer cycles.",
      invalid_request: "Invalid SSGF command.",
    };
    if (typeof code !== "string" || !Object.hasOwn(messages, code) || pending.logs.length !== 0) throw new Error("Invalid SSGF refusal.");
    this.pending = null; pending.cleanup(); pending.reject(new Error(messages[code]));
  }

  private finish(pending: Pending, value: unknown): void {
    this.pending = null;
    pending.cleanup(); pending.resolve(value);
  }

  private fail(error: Error): void {
    if (this.closed) return;
    this.closed = true;
    const pending = this.pending;
    this.pending = null;
    if (pending) { pending.cleanup(); pending.reject(error); }
    this.socket.onmessage = null;
    this.socket.onerror = null;
    this.socket.onclose = null;
    this.socket.close();
    this.onDisconnect(error);
  }
}
