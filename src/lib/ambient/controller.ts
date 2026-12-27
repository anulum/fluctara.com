// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bounded ambient prefetch and transport lifecycle

import { failureText } from "../failure-text";
import { fetchAmbientChunk } from "./api";
import { isFrame, validateAmbientRequest } from "./contracts";
import type { AmbientAnyHeader, AmbientAnyRequest, AmbientRate, AmbientSource } from "./contracts";
import type { WireCarrier } from "./carrier";

/**
 * What a bed asks the server to decide, and what the server decides it against.
 *
 * Supplied by the caller that owns gain policy, because this class deliberately
 * knows nothing of plans. Its presence is what makes a custody use the v2 request:
 * without it there is no carrier to declare, so there is nothing for a server to
 * enforce a level against and the older request is the honest one to send.
 */
export interface BedAdmissionRequest {
  /** Declared carrier schedule used for admission. */
  carrier: WireCarrier;
  /** Requested bed gain in decibels before server reduction. */
  requestedGainDb: number;
}
import { AmbientQueue } from "./queue";
import { revalidateAmbientSource } from "./source";

/** Player-owned correspondence between context and content, in sample frames. */
export interface AmbientAnchor { contextFrame: number; contentFrame: number }
/** Bed state only; never a command to pause or alter the carrier. */
/**
 * What a session actually played from one ambient source.
 *
 * Separate from status on purpose: status says how delivery is going, this says
 * how much audio was *heard*. The two differ whenever fetching runs ahead of
 * playback, which it always does, and only the second can be held against the
 * catalogue's approved use window.
 */
export interface AmbientConsumption {
  sourceId: string;
  sourceVersion: string;
  sampleRateHz: AmbientRate;
  /** Content frame custody began at. */
  startFrame: number;
  /** Latest content frame the worklet reported reaching. */
  consumedFrame: number;
  /** Frames played, from worklet progress — never from what was fetched. */
  consumedFrames: number;
  /** Frames the catalogue approves for this source at this rate. */
  approvedFrames: number;
  /**
   * Approved frames still unplayed.
   *
   * There is deliberately no "within the window" flag here. Delivery is bounded
   * by the same window — `fill` reserves nothing at or beyond `approvedFrames` —
   * so such a flag could never read false, and a check that cannot fail is worse
   * than no check: it implies an enforcement that lives somewhere else.
   */
  remainingApprovedFrames: number;
}

export interface AmbientStatus {
  state: "buffering" | "playing" | "interrupted" | "ended" | "stopped" | "error";
  message?: string;
  reservedBytes: number;
  pendingRequests: number;
}

/**
 * Own one bounded bed on an existing context; caller owns connection and gain policy.
 * Suspension preserves queued PCM and bounded in-flight fetches on the frozen clock.
 * Device interruption invalidates delivery; source replacement and stop still abort it.
 */
export class AmbientController {
  private generation = 0;
  private pending = new Set<AbortController>();
  private revalidation?: AbortController;
  private queue?: AmbientQueue;
  private request?: AmbientAnyRequest;
  // `number | undefined` rather than optional: this is cleared on every reset,
  // and assigning undefined to an optional property is not the same thing.
  private admittedGainDb: number | undefined;
  private source?: AmbientSource;
  private anchor: AmbientAnchor = { contextFrame: 0, contentFrame: 0 };
  private armed = false;
  private arming = false;
  private active = false;
  private disposed = false;
  private suspension: "none" | "retained" | "invalidated" = "none";
  private underruns = 0;
  private endFrame = 0;
  private readonly rate: AmbientRate;

  constructor(private readonly context: AudioContext, private readonly node: AudioWorkletNode,
    private readonly observe: (status: AmbientStatus) => void,
    private readonly admitted?: (gainDb: number) => void,
    private readonly admissionId?: string) {
    if (context.sampleRate !== 44100 && context.sampleRate !== 48000) throw new Error("Unsupported ambient sample rate");
    this.rate = context.sampleRate;
    node.port.onmessage = ({ data }: MessageEvent<unknown>) => this.progress(data);
    context.addEventListener("statechange", this.contextChanged);
  }

  /**
   * What this custody has played so far, or null when it holds none.
   *
   * A3 requires runtime consumed-frame evidence to be recorded separately from
   * source and probe qualification. This is that evidence, and it deliberately
   * reports the worklet's own progress rather than delivery: a session that
   * fetched four seconds and played one consumed one.
   */
  consumption(): AmbientConsumption | null {
    if (this.queue === undefined || this.source === undefined) return null;
    const consumedFrame = this.queue.consumedFrame;
    const startFrame = this.queue.startFrame;
    return {
      sourceId: this.source.source_id,
      sourceVersion: this.source.source_version,
      sampleRateHz: this.rate,
      startFrame,
      consumedFrame,
      consumedFrames: consumedFrame - startFrame,
      approvedFrames: this.endFrame,
      remainingApprovedFrames: this.endFrame - (consumedFrame - startFrame),
    };
  }

  /**
   * Start or replace bed custody; source changes leave the player epoch untouched.
   *
   * Passing `bed` declares the carrier this bed will play under, which makes the
   * server decide the level rather than take the plan's word for it. The level it
   * grants arrives with the first chunk and is reported through `admitted`.
   */
  start(source: AmbientSource, epoch: number, revision: number, anchor: AmbientAnchor,
    bed?: BedAdmissionRequest): void {
    if (this.disposed) throw new Error("Ambient controller is disposed");
    if (!isFrame(anchor.contextFrame) || !isFrame(anchor.contentFrame)) throw new Error("Invalid ambient anchor");
    const interval = {
      source_id: source.source_id,
      source_version: source.source_version, sample_rate_hz: this.rate,
      start_frame: anchor.contentFrame, frame_count: 2 * this.rate, request_id: "initial",
      playback_epoch: epoch, selection_revision: revision,
    };
    const request: AmbientAnyRequest = bed === undefined
      ? { schema_version: "fluctara.ambient-chunk-request.v1", ...interval }
      : { schema_version: "fluctara.ambient-chunk-request.v2", ...interval,
          carrier: bed.carrier, bed_gain_db: bed.requestedGainDb };
    validateAmbientRequest(request);
    if (!isFrame(source.approved_use_window_seconds * this.rate) || source.approved_use_window_seconds <= 0) {
      throw new Error("Invalid ambient source window");
    }
    this.anchor = { ...anchor };
    this.source = { ...source };
    this.request = request;
    this.admittedGainDb = undefined;
    this.endFrame = source.approved_use_window_seconds * this.rate;
    this.suspension = this.context.state === "suspended" ? "retained" : "none";
    this.active = true;
    this.reset();
  }

  private frame(contextFrame = Math.ceil(this.context.currentTime * this.rate)): number {
    return Math.min(this.endFrame, Math.max(this.anchor.contentFrame,
      this.anchor.contentFrame + contextFrame - this.anchor.contextFrame));
  }

  private reset(): void {
    this.revalidation?.abort();
    for (const controller of this.pending) controller.abort();
    this.generation++;
    this.armed = false;
    this.arming = false;
    this.underruns = 0;
    const start = this.frame();
    this.queue = new AmbientQueue({ ...this.request!, start_frame: start });
    this.node.port.postMessage({ type: "reset", generation: this.generation, startFrame: start, endFrame: this.endFrame });
    if (start >= this.endFrame) { this.active = false; this.report("ended"); return; }
    this.report("buffering");
    this.fill();
  }

  /**
   * Recheck current catalogue custody without resetting valid queued PCM.
   * False means failed or obsolete; failure stops only the current bed.
   * The player must await this before resuming a suspended context. Success is
   * source freshness only, not carrier qualification or permission to mix.
   */
  async revalidateSource(): Promise<boolean> {
    if (!this.active) return false;
    this.revalidation?.abort();
    const controller = new AbortController();
    this.revalidation = controller;
    const generation = this.generation;
    try {
      await revalidateAmbientSource(this.source!, controller.signal);
      return this.active && generation === this.generation && !controller.signal.aborted;
    } catch (error: unknown) {
      if (this.active && generation === this.generation && !controller.signal.aborted) {
        this.halt();
        this.report("error", failureText(error, "Ambient source revalidation failed. Select the source again."));
      }
      return false;
    } finally {
      if (this.revalidation === controller) this.revalidation = undefined;
    }
  }

  /**
   * Adopt the level the server admitted this bed at, once per custody.
   *
   * Called before the PCM is handed to the worklet, so a level the server lowered
   * is in force before the first sample it applies to is audible rather than
   * shortly after. A v1 header carries no level and there is nothing to adopt.
   *
   * Every chunk of one custody is decided against the same declared carrier, so
   * they must all name the same level. One that does not means the answers are
   * not coming from one policy, and a bed whose level is in question is stopped
   * rather than played at whichever number arrived first.
   */
  private adopt(header: AmbientAnyHeader): boolean {
    if (header.schema_version !== "fluctara.ambient-chunk.v2") return true;
    if (this.admittedGainDb === undefined) {
      this.admittedGainDb = header.admitted_bed_gain_db;
      this.admitted?.(header.admitted_bed_gain_db);
      return true;
    }
    if (this.admittedGainDb === header.admitted_bed_gain_db) return true;
    this.halt();
    this.report("error", "Ambient bed level changed mid-session. Select the source again.");
    return false;
  }

  private fill(): void {
    if (!this.active || this.context.state !== "running") return;
    const queue = this.queue!;
    while (this.pending.size < 2 && queue.size < 4 && queue.endFrame < this.endFrame) {
      const request = { ...this.request!, start_frame: queue.endFrame,
        frame_count: Math.min(2 * this.rate, this.endFrame - queue.endFrame), request_id: crypto.randomUUID() };
      if (!queue.reserve(request)) break;
      const controller = new AbortController();
      this.pending.add(controller);
      const generation = this.generation;
      void fetchAmbientChunk(request, this.source!, controller.signal, this.admissionId).then((chunk) => {
        if (!this.active || generation !== this.generation || !queue.accept(chunk)) return;
        // After the queue has taken the chunk and before the worklet is given
        // any of it: a level is only adopted from a chunk this custody actually
        // holds, and it is in force before the first sample it applies to.
        if (!this.adopt(chunk.header)) return;
        for (const ready of queue.chunks()) {
          if (ready.pcm.byteLength === 0) continue;
          this.node.port.postMessage({ type: "chunk", generation, startFrame: ready.header.start_frame, pcm: ready.pcm }, [ready.pcm.buffer]);
        }
        this.arm();
      }).catch((error: unknown) => {
        if (!this.active || generation !== this.generation || controller.signal.aborted) return;
        this.halt();
        this.report("error", failureText(error, "Ambient delivery failed. Select the source again."));
      }).finally(() => {
        this.pending.delete(controller);
        this.fill();
      });
    }
  }

  private arm(): void {
    if (this.armed || this.arming || this.context.state !== "running") return;
    const contextFrame = Math.max(this.anchor.contextFrame, Math.ceil(this.context.currentTime * this.rate) + 256);
    const contentFrame = this.frame(contextFrame);
    if (contentFrame >= this.endFrame) { this.halt(); this.report("ended"); return; }
    if (this.queue!.readyFrames(contentFrame) < Math.min(4 * this.rate, this.endFrame - contentFrame)) return;
    this.arming = true;
    this.node.port.postMessage({ type: "arm", generation: this.generation, contextFrame, contentFrame });
  }

  private progress(data: unknown): void {
    if (!this.active || typeof data !== "object" || data === null) return;
    const message = data as Record<string, unknown>;
    if (message.generation !== this.generation) return;
    if (message.type === "late") { this.reset(); return; }
    if (message.type === "armed") {
      this.armed = true;
      this.arming = false;
      this.report("playing");
      return;
    }
    if (message.type !== "progress" ||
        !isFrame(message.contentFrame) || !isFrame(message.underrunFrames)) return;
    if (message.ended === true && message.contentFrame >= this.endFrame) {
      this.halt(); this.report("ended"); return;
    }
    if (this.armed) {
      if (message.underrunFrames > this.underruns) { this.reset(); return; }
      this.underruns = message.underrunFrames;
      this.queue!.consume(message.contentFrame);
    } else if (this.queue!.endFrame <= this.frame() && this.pending.size === 0) {
      this.reset(); return;
    }
    this.arm();
    this.fill();
  }

  private readonly contextChanged = (): void => {
    if (!this.active) return;
    if (this.context.state === "closed") { this.stop(); return; }
    if (this.context.state === "suspended") {
      if (this.suspension !== "invalidated") this.suspension = "retained";
      this.report("interrupted");
      return;
    }
    if (this.context.state !== "running") {
      this.suspension = "invalidated";
      this.revalidation?.abort();
      for (const controller of this.pending) controller.abort();
      this.generation++;
      this.report("interrupted");
    } else if (this.suspension === "retained") {
      this.suspension = "none";
      this.report(this.armed ? "playing" : "buffering");
      this.arm();
      this.fill();
    } else {
      this.suspension = "none";
      this.reset();
    }
  };

  private halt(): void {
    this.revalidation?.abort();
    this.active = false;
    this.suspension = "none";
    this.generation++;
    for (const controller of this.pending) controller.abort();
    this.queue = undefined;
    this.node.port.postMessage({ type: "reset", generation: this.generation, startFrame: 0, endFrame: 0 });
  }

  /** Cancel delivery and fade only the bed; the caller's context stays open. */
  stop(): void { this.halt(); this.report("stopped"); }

  /** Release listeners and the bed node without touching other sources. */
  dispose(): void {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    this.context.removeEventListener("statechange", this.contextChanged);
    this.node.port.onmessage = null;
    this.node.port.postMessage({ type: "stop" });
    this.node.disconnect();
    this.node.port.close();
  }

  private report(state: AmbientStatus["state"], message?: string): void {
    this.observe({ state, message, reservedBytes: this.queue?.reservedBytes ?? 0, pendingRequests: this.pending.size });
  }
}
