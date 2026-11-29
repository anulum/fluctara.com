// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Web MIDI 1.0 (14-bit CC, NRPN, MPE) codec & safety-bound clamping tests
import { describe, expect, it, vi } from "vitest";
import type { PersonalConstraintResult } from "@/lib/api";
import {
  DEFAULT_MIDI_SAFETY_BOUNDS,
  MIDI_14BIT_CC_MAP,
  MIDI_14BIT_MAX,
  MIDI_NRPN_PARAMETER_MAP,
  WebMidiDecoder,
  connectWebMidiController,
  decodeMidi14ToPhysical,
  encode14BitCc,
  encodeMpeMessage,
  encodeNrpn14Bit,
  encodePhysicalToMidi14,
  evaluateInboundMidiSafety,
  narrowMidiBoundsFromCompiledSession,
  representableMidi14CodeRange,
  isWebMidiSupported,
  type DecodedMidiEvent,
  type MidiControlParameter,
  type MidiSafetyBounds,
  type MidiInputLike,
  type MidiOutputLike,
  type MidiParameterDecision,
} from "./webmidi-controller";

describe("14-bit CC, NRPN, MPE encoders & stateful decoder", () => {
  it("round-trips 14-bit CC pairs with exact 14-bit resolution and refuses invalid channels/CCs", () => {
    const decoder = new WebMidiDecoder();
    const raw14 = encodePhysicalToMidi14("carrier_hz", 432);
    const [msb, lsb] = encode14BitCc(0, MIDI_14BIT_CC_MAP.carrier_hz, raw14);
    expect(decoder.decode(msb)).toBeNull();
    const ev = decoder.decode(lsb);
    expect(ev?.kind).toBe("cc14");
    if (ev?.kind !== "cc14") throw new Error("expected cc14");
    expect(ev.value14).toBe(raw14);
    expect(ev.decision?.accepted).toBe(true);
    expect(ev.decision?.safeValue).toBeCloseTo(432, 0);

    // Unmapped 14-bit CC still decodes cleanly with null decision.
    const [uMsb, uLsb] = encode14BitCc(2, 1, 9001);
    expect(decoder.decode(uMsb)).toBeNull();
    const uEv = decoder.decode(uLsb);
    expect(uEv).toEqual({ kind: "cc14", channel: 2, ccMsb: 1, value14: 9001, decision: null });

    // Orphan LSB without prior MSB returns null cleanly.
    expect(decoder.decode(new Uint8Array([0xb3, 33, 10]))).toBeNull();
    expect(() => encode14BitCc(16, 1, 100)).toThrow(/channel/);
    expect(() => encode14BitCc(0, 32, 100)).toThrow(/0\.\.31/);
  });

  it("round-trips 14-bit NRPN sequences and clears active parameter on RPN null reset", () => {
    const decoder = new WebMidiDecoder();
    const raw14 = encodePhysicalToMidi14("kuramoto_r", 0.75);
    const packets = encodeNrpn14Bit(1, MIDI_NRPN_PARAMETER_MAP.kuramoto_r, raw14);
    expect(packets).toHaveLength(6);
    expect(decoder.decode(packets[0])).toBeNull();
    expect(decoder.decode(packets[1])).toBeNull();
    expect(decoder.decode(packets[2])).toBeNull();
    const ev = decoder.decode(packets[3]);
    expect(ev?.kind).toBe("nrpn");
    if (ev?.kind !== "nrpn") throw new Error("expected nrpn");
    expect(ev.parameterNumber).toBe(MIDI_NRPN_PARAMETER_MAP.kuramoto_r);
    expect(ev.decision?.accepted).toBe(true);
    expect(ev.decision?.safeValue).toBeCloseTo(0.75, 3);
    // RPN null reset (CC 101=127, CC 100=127) clears NRPN state so trailing CC 38 is ignored.
    expect(decoder.decode(packets[4])).toBeNull();
    expect(decoder.decode(packets[5])).toBeNull();
    expect(decoder.decode(new Uint8Array([0xb1, 38, 12]))).toBeNull();

    // Unmapped NRPN parameter decodes with null decision.
    const unmapped = encodeNrpn14Bit(0, 0x0555, 12345);
    expect(decoder.decode(unmapped[0])).toBeNull();
    expect(decoder.decode(unmapped[1])).toBeNull();
    expect(decoder.decode(unmapped[2])).toBeNull();
    expect(decoder.decode(unmapped[3])).toEqual({
      kind: "nrpn",
      channel: 0,
      parameterNumber: 0x0555,
      value14: 12345,
      decision: null,
    });
    expect(() => encodeNrpn14Bit(-1, 1, 1)).toThrow(/channel/);
  });

  it("encodes and decodes MPE note-on, note-off, 14-bit pitch bend, pressure, and CC 74 slide", () => {
    const decoder = new WebMidiDecoder();
    const noteOn = decoder.decode(encodeMpeMessage({ channel: 2, kind: "note_on", note: 64, value: 0.8 }));
    expect(noteOn?.kind === "mpe" && noteOn.voice.kind).toBe("note_on");

    const noteOff = decoder.decode(encodeMpeMessage({ channel: 2, kind: "note_off", note: 64, value: 0 }));
    expect(noteOff?.kind === "mpe" && noteOff.voice.kind).toBe("note_off");
    // Velocity-0 Note On maps to note_off per MIDI 1.0 spec.
    const vel0 = decoder.decode(new Uint8Array([0x92, 64, 0]));
    expect(vel0?.kind === "mpe" && vel0.voice.kind).toBe("note_off");

    const bend = decoder.decode(encodeMpeMessage({ channel: 3, kind: "pitch_bend", note: null, value: 0.5 }));
    expect(bend?.kind === "mpe" && bend.voice.value).toBeCloseTo(0.5, 3);

    const press = decoder.decode(encodeMpeMessage({ channel: 4, kind: "pressure", note: null, value: 0.6 }));
    expect(press?.kind === "mpe" && press.voice.kind).toBe("pressure");

    const slide = decoder.decode(encodeMpeMessage({ channel: 5, kind: "slide", note: null, value: 0.9 }));
    expect(slide?.kind === "mpe" && slide.voice.kind).toBe("slide");

    // Unknown status / too short messages return null safely.
    expect(decoder.decode(new Uint8Array([0xf8]))).toBeNull();
    expect(decoder.decode(new Uint8Array([0xc0, 5]))).toBeNull();
    expect(decoder.decode(new Uint8Array([0xb0, 120, 0]))).toBeNull();
    expect(() => encodeMpeMessage({ channel: 99, kind: "slide", note: null, value: 0.5 })).toThrow(/channel/);
  });

  it("refuses out-of-range inbound carrier, beat, and > 3 Hz visual strobe parameters fail-closed", () => {
    const decoder = new WebMidiDecoder(DEFAULT_MIDI_SAFETY_BOUNDS);

    // Inject 15 Hz visual strobe via 14-bit CC (wire range 0..60 Hz -> 15 Hz = 4096/16383) -> REFUSED!
    const strobe15 = Math.round((15 / 60) * MIDI_14BIT_MAX);
    const [sMsb, sLsb] = encode14BitCc(0, MIDI_14BIT_CC_MAP.visual_strobe_hz, strobe15);
    decoder.decode(sMsb);
    const sEv = decoder.decode(sLsb);
    expect(sEv?.kind).toBe("cc14");
    if (sEv?.kind !== "cc14") throw new Error("expected cc14");
    expect(sEv.decision?.accepted).toBe(false);
    expect(sEv.decision?.safeValue).toBe(3.0);
    expect(sEv.decision?.refusalReason).toMatch(/visual_strobe_hz/);

    // Inject 1800 Hz carrier via NRPN (exceeds 1000 Hz bound) -> REFUSED!
    const carrier1800 = Math.round((1800 / 2000) * MIDI_14BIT_MAX);
    const pkts = encodeNrpn14Bit(0, MIDI_NRPN_PARAMETER_MAP.carrier_hz, carrier1800);
    decoder.decode(pkts[0]);
    decoder.decode(pkts[1]);
    decoder.decode(pkts[2]);
    const cEv = decoder.decode(pkts[3]);
    expect(cEv?.kind === "nrpn" && cEv.decision?.accepted).toBe(false);

    // Non-finite direct check fails closed.
    expect(evaluateInboundMidiSafety("beat_hz", Number.NaN).accepted).toBe(false);
    expect(decodeMidi14ToPhysical("kuramoto_r", MIDI_14BIT_MAX)).toBe(1);
  });
});

describe("connectWebMidiController lifecycle, permission fallback & outbound safety", () => {
  it("returns unsupported on browsers lacking requestMIDIAccess and permission_denied when Chrome refuses", async () => {
    expect(isWebMidiSupported({})).toBe(false);
    const unsup = await connectWebMidiController({ navigator: {}, onEvent: vi.fn() });
    expect(unsup.status).toBe("unsupported");

    const denied = await connectWebMidiController({
      navigator: { requestMIDIAccess: async () => { throw new Error("User denied MIDI"); } },
      onEvent: vi.fn(),
    });
    expect(denied.status).toBe("permission_denied");
    if (denied.status === "permission_denied") {
      expect(denied.message).toContain("User denied MIDI");
    }
  });

  it("blocks unsafe inbound MIDI messages before onEvent, emits safe events, and sends bounded 14-bit CC/NRPN", async () => {
    const input: MidiInputLike = { id: "in-1", name: "Arturia KeyStep", onmidimessage: null };
    const sent: number[][] = [];
    const output: MidiOutputLike = {
      id: "out-1",
      name: "DAW Virtual Bus",
      send: (d) => sent.push(Array.from(d)),
    };
    const access = {
      inputs: new Map([[input.id, input]]),
      outputs: new Map([[output.id, output]]),
      onstatechange: null as (() => void) | null,
    };
    const events: DecodedMidiEvent[] = [];
    const refusals: MidiParameterDecision[] = [];
    const portsChanged = vi.fn();

    const res = await connectWebMidiController({
      navigator: { requestMIDIAccess: async () => access },
      onEvent: (e) => events.push(e),
      onSafetyRefusal: (d) => refusals.push(d),
      onPortsChanged: portsChanged,
    });
    expect(res.status).toBe("connected");
    if (res.status !== "connected") throw new Error("expected connected");
    expect(res.session.listInputs()).toHaveLength(1);
    expect(res.session.listOutputs()).toHaveLength(1);

    // Unsafe 20 Hz strobe -> refused, NEVER passed to onEvent!
    const [badMsb, badLsb] = encode14BitCc(0, MIDI_14BIT_CC_MAP.visual_strobe_hz, Math.round((20 / 60) * MIDI_14BIT_MAX));
    input.onmidimessage!({ data: badMsb });
    input.onmidimessage!({ data: badLsb });
    expect(events).toHaveLength(0);
    expect(refusals).toHaveLength(1);
    expect(refusals[0].parameter).toBe("visual_strobe_hz");

    // Safe 10 Hz beat -> delivered to onEvent!
    const [okMsb, okLsb] = encode14BitCc(0, MIDI_14BIT_CC_MAP.beat_hz, encodePhysicalToMidi14("beat_hz", 10));
    input.onmidimessage!({ data: okMsb });
    input.onmidimessage!({ data: okLsb });
    input.onmidimessage!({ data: null });
    expect(events).toHaveLength(1);

    // Outbound 14-bit CC and NRPN respect outputId filter and safety bounds.
    expect(res.session.sendParameter14Bit("carrier_hz", 528)).toBe(1);
    expect(res.session.sendParameter14Bit("beat_hz", 10, { useNrpn: true, outputId: "out-1" })).toBe(1);
    expect(res.session.sendParameter14Bit("beat_hz", 10, { outputId: "missing" })).toBe(0);
    expect(sent.length).toBe(8);

    // Port hot-plug triggers statechange reattachment.
    access.onstatechange!();
    expect(portsChanged).toHaveBeenCalledTimes(2);

    res.session.disconnect();
    expect(input.onmidimessage).toBeNull();
  });

  it("isolates 14-bit CC assembly per input port and retires decoder state on hot-unplug", async () => {
    const portA: MidiInputLike = { id: "port-a", name: "Port A", state: "connected", onmidimessage: null };
    const portB: MidiInputLike = { id: "port-b", name: "Port B", state: "connected", onmidimessage: null };
    const inputsMap = new Map<string, MidiInputLike>([
      [portA.id, portA],
      [portB.id, portB],
    ]);
    const access = {
      inputs: inputsMap,
      outputs: new Map(),
      onstatechange: null as (() => void) | null,
    };
    const events: DecodedMidiEvent[] = [];

    const res = await connectWebMidiController({
      navigator: { requestMIDIAccess: async () => access },
      onEvent: (e) => events.push(e),
    });
    expect(res.status).toBe("connected");
    if (res.status !== "connected") return;

    // Port A sends ONLY MSB for kuramoto_r; Port B sends ONLY LSB -> MUST NOT cross-assemble!
    const [msb, lsb] = encode14BitCc(0, MIDI_14BIT_CC_MAP.kuramoto_r, 8192);
    portA.onmidimessage!({ data: msb });
    portB.onmidimessage!({ data: lsb });
    expect(events).toHaveLength(0);

    // Hot-unplug Port A and reconnect it later: stale partial MSB from before unplug MUST be retired!
    inputsMap.delete(portA.id);
    access.onstatechange!();
    expect(portA.onmidimessage).toBeNull();

    const portAReconnected: MidiInputLike = {
      id: "port-a",
      name: "Port A",
      state: "connected",
      onmidimessage: null,
    };
    inputsMap.set(portAReconnected.id, portAReconnected);
    access.onstatechange!();
    portAReconnected.onmidimessage!({ data: lsb });
    expect(events).toHaveLength(0);

    // A complete pair from one single port DOES assemble cleanly.
    portAReconnected.onmidimessage!({ data: msb });
    portAReconnected.onmidimessage!({ data: lsb });
    expect(events).toHaveLength(1);
    expect(events[0].portId).toBe("port-a");
    res.session.disconnect();
  });

  it("separates RPN selection from NRPN so RPN Data Entry never mutates a previously selected NRPN", () => {
    const decoder = new WebMidiDecoder();
    // 1. Select NRPN 0x0103 (kuramoto_r) and send 0.250
    expect(decoder.decode([0xb0, 99, 0x02])).toBeNull(); // (0x0103 >> 7) === 2
    expect(decoder.decode([0xb0, 98, 0x03])).toBeNull(); // (0x0103 & 0x7f) === 3
    expect(decoder.decode([0xb0, 6, 32])).toBeNull();
    const first = decoder.decode([0xb0, 38, 0]);
    expect(first?.kind).toBe("nrpn");
    if (first?.kind === "nrpn") {
      expect(first.decision?.parameter).toBe("kuramoto_r");
      expect(first.decision?.safeValue).toBeCloseTo(0.25, 2);
    }

    // 2. Select standard RPN 0,0 (Pitch Bend Sensitivity) and send Data Entry -> MUST NOT emit NRPN!
    expect(decoder.decode([0xb0, 101, 0])).toBeNull();
    expect(decoder.decode([0xb0, 100, 0])).toBeNull();
    expect(decoder.decode([0xb0, 6, 12])).toBeNull();
    expect(decoder.decode([0xb0, 38, 0])).toBeNull();

    // 3. Standard RPN Null (CC 101=127, CC 100=127) returns to none and Data Entry remains ignored.
    expect(decoder.decode([0xb0, 101, 127])).toBeNull();
    expect(decoder.decode([0xb0, 100, 127])).toBeNull();
    expect(decoder.decode([0xb0, 6, 64])).toBeNull();
    expect(decoder.decode([0xb0, 38, 0])).toBeNull();
  });

  it("cancels a pending requestMIDIAccess via AbortSignal without attaching any input or statechange listeners", async () => {
    const port: MidiInputLike = { id: "late-in", name: "Late Synth", onmidimessage: null };
    const access = {
      inputs: new Map([[port.id, port]]),
      outputs: new Map(),
      onstatechange: null as (() => void) | null,
    };
    let resolveAccess!: (a: typeof access) => void;
    const accessPromise = new Promise<typeof access>((res) => {
      resolveAccess = res;
    });
    const controller = new AbortController();

    const connectPromise = connectWebMidiController({
      signal: controller.signal,
      navigator: { requestMIDIAccess: () => accessPromise },
      onEvent: vi.fn(),
    });

    controller.abort();
    resolveAccess(access);
    const res = await connectPromise;
    expect(res.status).toBe("aborted");
    expect(port.onmidimessage).toBeNull();
    expect(access.onstatechange).toBeNull();
  });

  it("encodes inclusive lower and upper safety bounds to representable 14-bit codes accepted by the receiver and refuses empty intervals", () => {
    // Upper limit carrier_hz = 1000 Hz must NOT round up to 8192 (1000.061 Hz > 1000)!
    const hiCode = encodePhysicalToMidi14("carrier_hz", 1000);
    const hiDecoded = decodeMidi14ToPhysical("carrier_hz", hiCode);
    expect(hiDecoded).toBeLessThanOrEqual(1000);
    expect(evaluateInboundMidiSafety("carrier_hz", hiDecoded).accepted).toBe(true);

    // Lower limit carrier_hz = 40 Hz must NOT round down below 40!
    const loCode = encodePhysicalToMidi14("carrier_hz", 40);
    const loDecoded = decodeMidi14ToPhysical("carrier_hz", loCode);
    expect(loDecoded).toBeGreaterThanOrEqual(40);
    expect(evaluateInboundMidiSafety("carrier_hz", loDecoded).accepted).toBe(true);

    // Impossible sub-quantum interval (step = 2000/16383 ≈ 0.122 Hz) has zero representable codes -> explicit refusal!
    const impossibleBounds = {
      ...DEFAULT_MIDI_SAFETY_BOUNDS,
      carrier_hz: { min: 500.01, max: 500.02 },
    };
    expect(representableMidi14CodeRange("carrier_hz", impossibleBounds)).toBeNull();
    expect(() => encodePhysicalToMidi14("carrier_hz", 500.015, impossibleBounds)).toThrow(RangeError);
  });

  it("monotonically narrows bounds from PersonalConstraintResult and never widens baseline safety limits", () => {
    const compiled = {
      schema: "fluctara.personal-constraint-result.v1",
      constraint_sha256: "abcdef0123456789",
      modalities: ["audio"],
      compilation: {
        ir: {
          channels: [
            {
              channel_id: "audio.main",
              modality_id: "audio",
              delivery_mode: "live_output",
              qualification_state: "constrained_output",
              limits: [
                { limit_id: "l1", quantity_id: "carrier_hz", unit_ucum: "Hz", minimum: 100, maximum: 440, certainty: "measured" },
                { limit_id: "l2", quantity_id: "master_gain", unit_ucum: "1", minimum: 0, maximum: 0.45, certainty: "measured" },
                // Attempt to widen carrier above baseline 1000 must be ignored (monotonic narrowing only).
                { limit_id: "l3", quantity_id: "carrier_hz", unit_ucum: "Hz", minimum: 10, maximum: 5000, certainty: "measured" },
              ],
            },
          ],
        },
      },
    } as unknown as Parameters<typeof narrowMidiBoundsFromCompiledSession>[0];

    const summary = narrowMidiBoundsFromCompiledSession(compiled, 0.4);
    expect(summary.source).toBe("compiled_session");
    expect(summary.constraintSha256).toBe("abcdef0123456789");
    expect(summary.bounds.carrier_hz).toEqual({ min: 100, max: 440 });
    expect(summary.bounds.master_gain).toEqual({ min: 0, max: 0.4 });
    // No live visual channel admitted -> visual strobe closed to [0, 0].
    expect(summary.bounds.visual_strobe_hz).toEqual({ min: 0, max: 0 });
  });

  it("intersects canonical PersonalConstraintResult.scalar_envelopes below wider channel limits", () => {
    const compiled = {
      schema: "fluctara.personal-constraint-result.v1",
      selected_candidate_id: "cand-scalar",
      programme_id: "alpha-focus",
      programme_version: "1.0.0",
      profile_revision: 1,
      context_revision: 1,
      capability_id: "cap-1",
      capability_revision: 1,
      qualification_id: "qual-1",
      qualification_version: 1,
      compile_at: "2026-11-28T12:00:00Z",
      constraint_sha256: "b".repeat(64),
      modalities: ["acoustic_audio"],
      routes: [],
      scalar_envelopes: [
        {
          adaptation_id: "adapt.master_gain",
          quantity_id: "master_gain",
          unit_ucum: "1",
          minimum: 0,
          applied: 0.3,
          maximum: 0.4,
        },
        {
          adaptation_id: "adapt.carrier",
          quantity_id: "carrier_hz",
          unit_ucum: "Hz",
          minimum: 180,
          applied: 240,
          maximum: 320,
        },
      ],
      duration_ns: 600_000_000_000,
      substitutions: [],
      calibration_requirements: [],
      warnings: [],
      explanation: [],
      compilation: {
        package_sha256: "a".repeat(64),
        inputs_sha256: "b".repeat(64),
        ir_sha256: "c".repeat(64),
        ir: {
          ir_id: "ir-1",
          timing: { duration_ns: 600_000_000_000 },
          channels: [
            {
              channel_id: "ch-audio",
              modality_id: "acoustic_audio",
              emitted_energy_modality_id: "acoustic_audio",
              site: { site_id: "ears" },
              delivery_mode: "live_output",
              qualification_state: "qualified_output",
              limits: [
                {
                  quantity_id: "master_gain",
                  unit_ucum: "1",
                  minimum: 0,
                  maximum: 0.9,
                },
              ],
            },
          ],
        },
      },
    } as unknown as PersonalConstraintResult;

    const narrowed = narrowMidiBoundsFromCompiledSession(compiled, 0.85);
    expect(narrowed.bounds.master_gain).toEqual({ min: 0, max: 0.4 });
    expect(narrowed.bounds.carrier_hz).toEqual({ min: 180, max: 320 });
    expect(evaluateInboundMidiSafety("master_gain", 0.3, narrowed.bounds).accepted).toBe(true);
    expect(evaluateInboundMidiSafety("master_gain", 0.6, narrowed.bounds).accepted).toBe(false);
  });

  it("never drops any inbound-valid 14-bit code in an exact inclusive singleton interval across all 16,384 codes", () => {
    const parameters: MidiControlParameter[] = [
      "carrier_hz",
      "beat_hz",
      "breath_phase",
      "kuramoto_r",
      "master_gain",
      "visual_strobe_hz",
    ];
    // Explicitly check carrier code 336 (41.018128547885 Hz) and every other code in [0..16383].
    for (const parameter of parameters) {
      for (let code = 0; code <= MIDI_14BIT_MAX; code += 1) {
        const decoded = decodeMidi14ToPhysical(parameter, code);
        const singletonBounds: MidiSafetyBounds = {
          ...DEFAULT_MIDI_SAFETY_BOUNDS,
          [parameter]: { min: decoded, max: decoded },
        };
        const inbound = evaluateInboundMidiSafety(parameter, decoded, singletonBounds);
        expect(inbound.accepted).toBe(true);
        const range = representableMidi14CodeRange(parameter, singletonBounds);
        expect(range).toEqual({ minCode: code, maxCode: code });
        if (code === 336 || code === 0 || code === 8191 || code === MIDI_14BIT_MAX) {
          expect(encodePhysicalToMidi14(parameter, decoded, singletonBounds)).toBe(code);
        }
      }
    }
  });

  it("preserves empty intersections for disjoint compiler bounds and refuses both inbound and outbound controls", () => {
    const compiled = {
      schema: "fluctara.personal-constraint-result.v1",
      selected_candidate_id: "cand-disjoint",
      programme_id: "low-carrier",
      programme_version: "1.0.0",
      profile_revision: 1,
      context_revision: 1,
      capability_id: "cap-1",
      capability_revision: 1,
      qualification_id: "qual-1",
      qualification_version: 1,
      compile_at: "2026-11-28T13:00:00Z",
      constraint_sha256: "e".repeat(64),
      modalities: ["acoustic_audio"],
      routes: [],
      scalar_envelopes: [
        {
          adaptation_id: "adapt.carrier_low",
          quantity_id: "carrier_hz",
          unit_ucum: "Hz",
          minimum: 25,
          applied: 28,
          maximum: 31.25190746505524,
        },
      ],
      duration_ns: 600_000_000_000,
      substitutions: [],
      calibration_requirements: [],
      warnings: [],
      explanation: [],
      compilation: {
        package_sha256: "a".repeat(64),
        inputs_sha256: "b".repeat(64),
        ir_sha256: "c".repeat(64),
        ir: {
          ir_id: "ir-disjoint",
          timing: { duration_ns: 600_000_000_000 },
          channels: [
            {
              channel_id: "ch-audio",
              modality_id: "acoustic_audio",
              emitted_energy_modality_id: "acoustic_audio",
              site: { site_id: "ears" },
              delivery_mode: "live_output",
              qualification_state: "qualified_output",
              limits: [
                {
                  quantity_id: "carrier_hz",
                  unit_ucum: "Hz",
                  minimum: 25,
                  maximum: 31.25190746505524,
                },
                {
                  quantity_id: "carrier_hz",
                  unit_ucum: "Hz",
                  minimum: 20,
                  maximum: 500,
                },
              ],
            },
          ],
        },
      },
    } as unknown as PersonalConstraintResult;

    const narrowed = narrowMidiBoundsFromCompiledSession(compiled, 0.8);
    expect(narrowed.bounds.carrier_hz.min).toBeGreaterThan(narrowed.bounds.carrier_hz.max);
    expect(narrowed.narrowedParameters).toContain("carrier_hz");
    expect(
      evaluateInboundMidiSafety("carrier_hz", 31.25190746505524, narrowed.bounds).accepted,
    ).toBe(false);
    expect(evaluateInboundMidiSafety("carrier_hz", 40, narrowed.bounds).accepted).toBe(false);
    expect(evaluateInboundMidiSafety("carrier_hz", 200, narrowed.bounds).accepted).toBe(false);
    expect(representableMidi14CodeRange("carrier_hz", narrowed.bounds)).toBeNull();
    expect(() =>
      encodePhysicalToMidi14("carrier_hz", 31.25190746505524, narrowed.bounds),
    ).toThrow(RangeError);
  });
});
