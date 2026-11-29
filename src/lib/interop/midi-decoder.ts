// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Stateful Web MIDI 1.0 byte-stream decoder with fail-closed safety evaluation

import {
  decodeMidi14ToPhysical,
  MIDI_14BIT_CC_MAP,
  MIDI_NRPN_PARAMETER_MAP,
  type MpeVoiceEvent,
} from "./midi-codec";
import {
  DEFAULT_MIDI_SAFETY_BOUNDS,
  evaluateInboundMidiSafety,
  type MidiControlParameter,
  type MidiParameterDecision,
  type MidiSafetyBounds,
} from "./midi-safety";

/** Decoded outbound/inbound Web MIDI event emitted by {@link WebMidiDecoder}. */
export type DecodedMidiEvent =
  | {
      /** 14-bit paired control-change event. */
      readonly kind: "cc14";
      /** Source MIDI input port identifier when received via {@link connectWebMidiController}. */
      readonly portId?: string;
      /** Zero-based MIDI channel (`0..15`). */
      readonly channel: number;
      /** Paired MSB controller number (`0..31`). */
      readonly ccMsb: number;
      /** Assembled 14-bit unsigned integer (`0..16383`). */
      readonly value14: number;
      /** Safety evaluation decision when mapped, otherwise `null`. */
      readonly decision: MidiParameterDecision | null;
    }
  | {
      /** 14-bit Non-Registered Parameter Number event. */
      readonly kind: "nrpn";
      /** Source MIDI input port identifier when received via {@link connectWebMidiController}. */
      readonly portId?: string;
      /** Zero-based MIDI channel (`0..15`). */
      readonly channel: number;
      /** 14-bit NRPN parameter number (`0..16383`). */
      readonly parameterNumber: number;
      /** Assembled 14-bit unsigned integer (`0..16383`). */
      readonly value14: number;
      /** Safety evaluation decision when mapped, otherwise `null`. */
      readonly decision: MidiParameterDecision | null;
    }
  | {
      /** Per-voice MPE modulation event. */
      readonly kind: "mpe";
      /** Source MIDI input port identifier when received via {@link connectWebMidiController}. */
      readonly portId?: string;
      /** Structured MPE voice payload. */
      readonly voice: MpeVoiceEvent;
    };

const CC_TO_PARAM = new Map<number, MidiControlParameter>(
  (Object.entries(MIDI_14BIT_CC_MAP) as Array<[MidiControlParameter, number]>).map(([p, cc]) => [
    cc,
    p,
  ]),
);

const NRPN_TO_PARAM = new Map<number, MidiControlParameter>(
  (Object.entries(MIDI_NRPN_PARAMETER_MAP) as Array<[MidiControlParameter, number]>).map(
    ([p, nrpn]) => [nrpn, p],
  ),
);

type ParameterFamily = "none" | "nrpn" | "rpn";

/**
 * Stateful single-port Web MIDI 1.0 byte-stream decoder supporting paired 14-bit CC,
 * strict RPN-vs-NRPN parameter family isolation, and MPE per-voice modulation, with
 * mandatory fail-closed safety-bound evaluation on every mapped control parameter.
 */
export class WebMidiDecoder {
  private readonly ccMsb = new Map<string, number>();
  private readonly activeFamily = new Map<number, ParameterFamily>();
  private readonly nrpnMsb = new Map<number, number>();
  private readonly nrpnLsb = new Map<number, number>();
  private readonly rpnMsb = new Map<number, number>();
  private readonly rpnLsb = new Map<number, number>();
  private readonly dataMsb = new Map<number, number>();
  private readonly getSafetyBounds: () => Readonly<MidiSafetyBounds>;

  constructor(
    safetyBoundsOrGetter:
      | Readonly<MidiSafetyBounds>
      | (() => Readonly<MidiSafetyBounds>) = DEFAULT_MIDI_SAFETY_BOUNDS,
    private readonly portId?: string,
  ) {
    this.getSafetyBounds =
      typeof safetyBoundsOrGetter === "function"
        ? safetyBoundsOrGetter
        : () => safetyBoundsOrGetter;
  }

  /** Clear all buffered MSB, RPN, and NRPN assembly state for this port. */
  reset(): void {
    this.ccMsb.clear();
    this.activeFamily.clear();
    this.nrpnMsb.clear();
    this.nrpnLsb.clear();
    this.rpnMsb.clear();
    this.rpnLsb.clear();
    this.dataMsb.clear();
  }

  /** Decode one raw Web MIDI message byte array, returning a structured event or `null` when buffering MSB/address bytes. */
  decode(data: Uint8Array | readonly number[]): DecodedMidiEvent | null {
    if (data.length < 2) return null;
    const status = data[0];
    const kind = status & 0xf0;
    const channel = status & 0x0f;

    if (kind === 0x90 && data.length >= 3) {
      const note = data[1] & 0x7f;
      const vel = data[2] & 0x7f;
      return {
        kind: "mpe",
        portId: this.portId,
        voice: {
          channel,
          kind: vel === 0 ? "note_off" : "note_on",
          note,
          value: vel / 127,
        },
      };
    }
    if (kind === 0x80 && data.length >= 3) {
      return {
        kind: "mpe",
        portId: this.portId,
        voice: {
          channel,
          kind: "note_off",
          note: data[1] & 0x7f,
          value: (data[2] & 0x7f) / 127,
        },
      };
    }
    if (kind === 0xe0 && data.length >= 3) {
      const raw14 = (data[1] & 0x7f) | ((data[2] & 0x7f) << 7);
      const bend = Math.max(-1, Math.min(1, (raw14 - 8192) / 8192));
      return {
        kind: "mpe",
        portId: this.portId,
        voice: { channel, kind: "pitch_bend", note: null, value: bend },
      };
    }
    if (kind === 0xd0) {
      return {
        kind: "mpe",
        portId: this.portId,
        voice: { channel, kind: "pressure", note: null, value: (data[1] & 0x7f) / 127 },
      };
    }
    if (kind !== 0xb0 || data.length < 3) return null;

    const cc = data[1] & 0x7f;
    const val = data[2] & 0x7f;

    // MPE Slide (CC 74)
    if (cc === 74) {
      return {
        kind: "mpe",
        portId: this.portId,
        voice: { channel, kind: "slide", note: null, value: val / 127 },
      };
    }

    // NRPN address selection (CC 99 MSB, CC 98 LSB) — clears any active RPN and pending Data Entry MSB.
    if (cc === 99 || cc === 98) {
      if (this.activeFamily.get(channel) !== "nrpn") {
        this.nrpnMsb.delete(channel);
        this.nrpnLsb.delete(channel);
      }
      this.rpnMsb.delete(channel);
      this.rpnLsb.delete(channel);
      this.dataMsb.delete(channel);
      if (cc === 99) this.nrpnMsb.set(channel, val);
      else this.nrpnLsb.set(channel, val);
      if (this.nrpnMsb.get(channel) === 127 && this.nrpnLsb.get(channel) === 127) {
        this.nrpnMsb.delete(channel);
        this.nrpnLsb.delete(channel);
        this.activeFamily.set(channel, "none");
      } else {
        this.activeFamily.set(channel, "nrpn");
      }
      return null;
    }

    // RPN address selection (CC 101 MSB, CC 100 LSB) — ALWAYS clears active NRPN state so subsequent
    // RPN Data Entry (e.g. Pitch Bend Sensitivity RPN 0,0) can never mutate an earlier NRPN!
    // Standard RPN Null (CC 101=127 + CC 100=127) transitions the active family back to "none".
    if (cc === 101 || cc === 100) {
      if (this.activeFamily.get(channel) !== "rpn") {
        this.rpnMsb.delete(channel);
        this.rpnLsb.delete(channel);
      }
      this.nrpnMsb.delete(channel);
      this.nrpnLsb.delete(channel);
      this.dataMsb.delete(channel);
      if (cc === 101) this.rpnMsb.set(channel, val);
      else this.rpnLsb.set(channel, val);
      if (this.rpnMsb.get(channel) === 127 && this.rpnLsb.get(channel) === 127) {
        this.rpnMsb.delete(channel);
        this.rpnLsb.delete(channel);
        this.activeFamily.set(channel, "none");
      } else {
        this.activeFamily.set(channel, "rpn");
      }
      return null;
    }

    // Data Entry MSB (CC 6) — only buffered while an active NRPN address is selected.
    if (cc === 6) {
      if (this.activeFamily.get(channel) === "nrpn") {
        this.dataMsb.set(channel, val);
      } else {
        this.dataMsb.delete(channel);
      }
      return null;
    }

    // Data Entry LSB (CC 38) — emits NRPN only when active family is "nrpn" with complete address.
    if (cc === 38) {
      if (this.activeFamily.get(channel) !== "nrpn") return null;
      const pMsb = this.nrpnMsb.get(channel);
      const pLsb = this.nrpnLsb.get(channel);
      const dMsb = this.dataMsb.get(channel);
      if (pMsb === undefined || pLsb === undefined || dMsb === undefined) return null;
      const parameterNumber = (pMsb << 7) | pLsb;
      const value14 = (dMsb << 7) | val;
      const param = NRPN_TO_PARAM.get(parameterNumber) ?? null;
      const decision = param
        ? evaluateInboundMidiSafety(
            param,
            decodeMidi14ToPhysical(param, value14),
            this.getSafetyBounds(),
          )
        : null;
      return { kind: "nrpn", portId: this.portId, channel, parameterNumber, value14, decision };
    }

    // Paired 14-bit CC (MSB 0..31 -> LSB 32..63)
    if (cc <= 31) {
      this.ccMsb.set(`${channel}:${cc}`, val);
      return null;
    }
    if (cc <= 63) {
      const msbCc = cc - 32;
      const msbVal = this.ccMsb.get(`${channel}:${msbCc}`);
      if (msbVal === undefined) return null;
      const value14 = (msbVal << 7) | val;
      const param = CC_TO_PARAM.get(msbCc) ?? null;
      const decision = param
        ? evaluateInboundMidiSafety(
            param,
            decodeMidi14ToPhysical(param, value14),
            this.getSafetyBounds(),
          )
        : null;
      return { kind: "cc14", portId: this.portId, channel, ccMsb: msbCc, value14, decision };
    }

    return null;
  }
}
