// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Command-generation fence of one /ws/closedloop socket

/** The `command_ack` request a client sends to confirm one tagged frequency proposal. */
export interface ClosedLoopAckRequest {
  /** Socket action name. */
  readonly action: "command_ack";
  /** Generation that proposed the target. */
  readonly command_generation: number;
  /** Monotonic number of this proposal on the socket, echoed by the server. */
  readonly command_id: number;
  /** Proposed beat target in hertz. */
  readonly target_hz: number;
}

/** What to do with one `frequency_update`: retune now, ask the server first, or nothing. */
export type ClosedLoopProposalDecision =
  | {
      /** Retune now: an untagged frame from a server without the generation protocol. */
      readonly kind: "apply";
      /** Beat target to apply, in hertz. */
      readonly targetHz: number;
    }
  | {
      /** Ask the server to confirm the proposal's generation before retuning. */
      readonly kind: "acknowledge";
      /** The `command_ack` to send. */
      readonly request: ClosedLoopAckRequest;
    }
  | {
      /** Drop the proposal: refused, stopped or another generation, or no run is wanted. */
      readonly kind: "ignore";
    };

interface PendingCommand {
  readonly commandId: number;
  readonly generation: number;
  readonly targetHz: number;
}

/**
 * Two-phase application of server frequency proposals on one `/ws/closedloop` socket.
 *
 * A tagged `frequency_update` is only a proposal. It is queued under a monotonic `command_id`
 * and retunes nothing until the server acknowledges, under its cross-process side-effect guard,
 * that the proposal's generation is still live. A stop committed by another process therefore
 * never reaches the tone. Untagged frames from a server without the generation protocol apply
 * directly.
 *
 * The fence belongs to one socket: every `start` exchange on a new socket begins with
 * {@link ClosedLoopCommandFence.reset}, because the next coordinator may count its generations
 * from a lower number.
 */
export class ClosedLoopCommandFence {
  private activeGeneration: number | null = null;
  private stoppedGeneration = 0;
  private pending: PendingCommand[] = [];
  private nextCommandId = 1;
  private lastAppliedCommandId = 0;

  /** Forget every generation, proposal and command number, as on a new socket. */
  reset(): void {
    this.activeGeneration = null;
    this.stoppedGeneration = 0;
    this.pending = [];
    this.nextCommandId = 1;
    this.lastAppliedCommandId = 0;
  }

  /** Adopt the generation a `started` frame names while the run is wanted and it is not refused. */
  started(generation: unknown, live: boolean): void {
    if (live && typeof generation === "number" && generation > this.stoppedGeneration) {
      this.activeGeneration = generation;
    }
  }

  /**
   * Judge one `frequency_update` of `targetHz` tagged with `generation` (or untagged).
   * A tagged proposal of the live generation is queued and must be acknowledged; one of a
   * refused, stopped or other generation is ignored.
   */
  proposed(targetHz: number, generation: unknown, live: boolean): ClosedLoopProposalDecision {
    if (typeof generation !== "number") {
      return { kind: "apply", targetHz };
    }
    if (
      !live ||
      generation <= this.stoppedGeneration ||
      (this.activeGeneration !== null && generation !== this.activeGeneration)
    ) {
      return { kind: "ignore" };
    }
    this.activeGeneration ??= generation;
    const commandId = this.nextCommandId;
    this.nextCommandId += 1;
    this.pending.push({ commandId, generation, targetHz });
    return {
      kind: "acknowledge",
      request: {
        action: "command_ack",
        command_generation: generation,
        command_id: commandId,
        target_hz: targetHz,
      },
    };
  }

  /**
   * Judge the server's `command_ack` reply and return the beat to apply, or `null`.
   *
   * Only `accepted: true` accepts; any other value refuses, fail-closed, and drops every
   * pending proposal of that generation or older. An accepted reply is matched to its proposal
   * by `command_id`, or by generation and target when the reply names no id. A late reply for
   * a proposal older than one already applied never undoes the newer beat.
   */
  acknowledged(reply: Readonly<Record<string, unknown>>, live: boolean): number | null {
    const generation =
      typeof reply.command_generation === "number" ? reply.command_generation : 0;
    if (reply.accepted !== true) {
      this.pending = this.pending.filter((entry) => entry.generation > generation);
      this.stoppedGeneration = Math.max(this.stoppedGeneration, generation);
      return null;
    }
    if (
      !live ||
      generation <= this.stoppedGeneration ||
      (this.activeGeneration !== null && this.activeGeneration !== generation)
    ) {
      return null;
    }
    const replyHz = typeof reply.target_hz === "number" ? reply.target_hz : null;
    const commandId = reply.command_id;
    const matchIdx =
      typeof commandId === "number"
        ? this.pending.findIndex(
            (entry) => entry.commandId === commandId && entry.generation === generation,
          )
        : this.pending.findIndex(
            (entry) =>
              entry.generation === generation &&
              (replyHz === null || Math.abs(entry.targetHz - replyHz) < 1e-9),
          );
    if (matchIdx < 0) {
      return null;
    }
    const [matched] = this.pending.splice(matchIdx, 1);
    if (matched.commandId <= this.lastAppliedCommandId) {
      return null;
    }
    this.lastAppliedCommandId = matched.commandId;
    return replyHz ?? matched.targetHz;
  }
}
