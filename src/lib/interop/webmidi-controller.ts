// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser Web MIDI 1.0 controller (14-bit CC, NRPN, MPE) with Personal Constraint Compiler clamping

import {
  encode14BitCc,
  encodeNrpn14Bit,
  encodePhysicalToMidi14,
  MIDI_14BIT_CC_MAP,
  MIDI_NRPN_PARAMETER_MAP,
} from "./midi-codec";
import { failureText } from "../failure-text";
import { WebMidiDecoder, type DecodedMidiEvent } from "./midi-decoder";
import {
  DEFAULT_MIDI_SAFETY_BOUNDS,
  type MidiControlParameter,
  type MidiParameterDecision,
  type MidiSafetyBounds,
} from "./midi-safety";

export * from "./midi-codec";
export * from "./midi-decoder";
export * from "./midi-safety";

/** Minimal Web MIDI port contract for deterministic unit testing and real Chromium Web MIDI. */
export interface MidiPortLike {
  /** Stable port identifier assigned by the browser. */
  readonly id: string;
  /** Human-readable device or bus name. */
  readonly name?: string | null;
  /** Manufacturer label if exposed. */
  readonly manufacturer?: string | null;
  /** Connection state (`"connected"` or `"disconnected"`). */
  readonly state?: string;
}

/** Minimal Web MIDI input port contract. */
export interface MidiInputLike extends MidiPortLike {
  /** Inbound MIDI byte-packet handler. */
  onmidimessage: ((event: { data: Uint8Array | null }) => void) | null;
}

/** Minimal Web MIDI output port contract. */
export interface MidiOutputLike extends MidiPortLike {
  /** Transmit a raw MIDI byte packet to this output port. */
  send(data: number[] | Uint8Array): void;
}

/** Minimal `MIDIAccess` contract returned by `navigator.requestMIDIAccess`. */
export interface MidiAccessLike {
  /** Currently known MIDI input ports keyed by `id`. */
  readonly inputs: ReadonlyMap<string, MidiInputLike>;
  /** Currently known MIDI output ports keyed by `id`. */
  readonly outputs: ReadonlyMap<string, MidiOutputLike>;
  /** Hot-plug port state change listener. */
  onstatechange?: (() => void) | null;
}

/** Minimal browser navigator surface exposing Web MIDI 1.0 (`requestMIDIAccess`). */
export interface MidiNavigatorLike {
  /** Request permission-prompted Web MIDI 1.0 access. */
  requestMIDIAccess?: (options?: { sysex?: boolean }) => Promise<MidiAccessLike>;
}

/** Whether the current browser exposes the Web MIDI 1.0 API (absent in Safari). */
export function isWebMidiSupported(nav?: MidiNavigatorLike): boolean {
  const target =
    nav ?? (typeof navigator !== "undefined" ? (navigator as unknown as MidiNavigatorLike) : undefined);
  return typeof target?.requestMIDIAccess === "function";
}

/** Active permission-granted Web MIDI 1.0 controller session. */
export interface WebMidiSession {
  /** Currently discovered MIDI input port labels. */
  listInputs(): readonly MidiPortLike[];
  /** Currently discovered MIDI output port labels. */
  listOutputs(): readonly MidiPortLike[];
  /** Send a safety-bounded representable 14-bit CC/NRPN parameter update to connected MIDI outputs. */
  sendParameter14Bit(
    parameter: MidiControlParameter,
    physicalValue: number,
    options?: { channel?: number; outputId?: string; useNrpn?: boolean },
  ): number;
  /** Detach all MIDI input listeners and retire all per-port decoders cleanly. */
  disconnect(): void;
}

/** Result of attempting to open permission-prompted Web MIDI 1.0 access. */
export type WebMidiConnectResult =
  | {
      /** Outcome of requesting access to Web MIDI. */
      readonly status: "connected";
      /** Connected session for the admitted MIDI device. */
      readonly session: WebMidiSession;
    }
  | {
      /** Outcome of requesting access to Web MIDI. */
      readonly status: "aborted";
      /** Explanation of the unavailable connection. */
      readonly message: string;
    }
  | {
      /** Outcome of requesting access to Web MIDI. */
      readonly status: "unsupported";
      /** Explanation of the unavailable connection. */
      readonly message: string;
    }
  | {
      /** Outcome of requesting access to Web MIDI. */
      readonly status: "permission_denied";
      /** Explanation of the unavailable connection. */
      readonly message: string;
    };

/**
 * Request Web MIDI 1.0 access (`sysex: false`), wire per-port inbound 14-bit CC / NRPN / MPE
 * decoding through live safety bounds, retire disconnected port state on hot-unplug, and honour
 * `AbortSignal` so leaving the route before `requestMIDIAccess` resolves never attaches listeners.
 */
export async function connectWebMidiController(options: {
  /** Optional custom navigator for deterministic tests. */
  navigator?: MidiNavigatorLike;
  /** Static safety bounds (used when `getSafetyBounds` is omitted). */
  safetyBounds?: Readonly<MidiSafetyBounds>;
  /** Dynamic safety-bounds reader reflecting the active compiled user/session envelope. */
  getSafetyBounds?: () => Readonly<MidiSafetyBounds>;
  /** AbortSignal cancelling a pending `requestMIDIAccess` before any listeners are attached. */
  signal?: AbortSignal;
  /** Callback receiving safety-verified decoded events. */
  onEvent: (event: DecodedMidiEvent) => void;
  /** Callback invoked when an inbound MIDI command violates active safety bounds. */
  onSafetyRefusal?: (decision: MidiParameterDecision) => void;
  /** Callback notified when input/output port inventories change. */
  onPortsChanged?: (inputs: readonly MidiPortLike[], outputs: readonly MidiPortLike[]) => void;
}): Promise<WebMidiConnectResult> {
  if (options.signal?.aborted) {
    return { status: "aborted", message: "Web MIDI connection request was cancelled." };
  }
  const nav =
    options.navigator ??
    (typeof navigator !== "undefined" ? (navigator as unknown as MidiNavigatorLike) : undefined);
  if (!isWebMidiSupported(nav)) {
    return {
      status: "unsupported",
      message:
        "Web MIDI 1.0 is unavailable in this browser (Safari does not implement Web MIDI). Use Chromium desktop/Android or the local native bridge.",
    };
  }

  let access: MidiAccessLike;
  try {
    access = await nav!.requestMIDIAccess!({ sysex: false });
  } catch (err) {
    if (options.signal?.aborted) {
      return { status: "aborted", message: "Web MIDI connection request was cancelled." };
    }
    const detail = failureText(err, "Permission denied");
    return {
      status: "permission_denied",
      message: `Web MIDI access was refused (${detail}). Re-enable MIDI device permission in browser site settings to connect controllers.`,
    };
  }

  if (options.signal?.aborted) {
    return { status: "aborted", message: "Web MIDI connection request was cancelled." };
  }

  const readBounds =
    options.getSafetyBounds ?? (() => options.safetyBounds ?? DEFAULT_MIDI_SAFETY_BOUNDS);
  const portDecoders = new Map<string, WebMidiDecoder>();
  const attachedInputs = new Map<string, MidiInputLike>();
  let disconnected = false;

  const syncInputs = (): void => {
    if (disconnected) return;
    const liveIds = new Set<string>();
    for (const input of access.inputs.values()) {
      if (input.state === "disconnected") {
        input.onmidimessage = null;
        continue;
      }
      liveIds.add(input.id);
      let decoder = portDecoders.get(input.id);
      if (!decoder) {
        decoder = new WebMidiDecoder(readBounds, input.id);
        portDecoders.set(input.id, decoder);
      }
      const portDecoder = decoder;
      attachedInputs.set(input.id, input);
      input.onmidimessage = (ev) => {
        if (disconnected || !ev.data) return;
        const decoded = portDecoder.decode(ev.data);
        if (!decoded) return;
        if (
          (decoded.kind === "cc14" || decoded.kind === "nrpn") &&
          decoded.decision &&
          !decoded.decision.accepted
        ) {
          options.onSafetyRefusal?.(decoded.decision);
          return;
        }
        options.onEvent(decoded);
      };
    }

    // Retire decoders and detach listeners for any hot-unplugged or disconnected input port.
    for (const [id, oldInput] of Array.from(attachedInputs.entries())) {
      if (!liveIds.has(id)) {
        oldInput.onmidimessage = null;
        attachedInputs.delete(id);
        const oldDecoder = portDecoders.get(id);
        oldDecoder?.reset();
        portDecoders.delete(id);
      }
    }

    const activeInputs = Array.from(access.inputs.values()).filter(
      (port) => port.state !== "disconnected",
    );
    const activeOutputs = Array.from(access.outputs.values()).filter(
      (port) => port.state !== "disconnected",
    );
    options.onPortsChanged?.(activeInputs, activeOutputs);
  };

  syncInputs();
  access.onstatechange = () => syncInputs();

  const disconnect = (): void => {
    if (disconnected) return;
    disconnected = true;
    access.onstatechange = null;
    for (const input of attachedInputs.values()) {
      input.onmidimessage = null;
    }
    for (const input of access.inputs.values()) {
      input.onmidimessage = null;
    }
    for (const decoder of portDecoders.values()) {
      decoder.reset();
    }
    attachedInputs.clear();
    portDecoders.clear();
  };

  options.signal?.addEventListener("abort", disconnect, { once: true });

  return {
    status: "connected",
    session: {
      listInputs: () =>
        Array.from(access.inputs.values()).filter((port) => port.state !== "disconnected"),
      listOutputs: () =>
        Array.from(access.outputs.values()).filter((port) => port.state !== "disconnected"),
      sendParameter14Bit(parameter, physicalValue, sendOpts = {}) {
        const channel = sendOpts.channel ?? 0;
        const value14 = encodePhysicalToMidi14(parameter, physicalValue, readBounds());
        const packets = sendOpts.useNrpn
          ? encodeNrpn14Bit(channel, MIDI_NRPN_PARAMETER_MAP[parameter], value14)
          : encode14BitCc(channel, MIDI_14BIT_CC_MAP[parameter], value14);
        let sentCount = 0;
        for (const out of access.outputs.values()) {
          if (out.state === "disconnected") continue;
          if (sendOpts.outputId && out.id !== sendOpts.outputId) continue;
          for (const pkt of packets) out.send(pkt);
          sentCount += 1;
        }
        return sentCount;
      },
      disconnect() {
        options.signal?.removeEventListener("abort", disconnect);
        disconnect();
      },
    },
  };
}
