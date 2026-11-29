// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — MidiInteropPanel permission fallback, unsupported browser & safety refusal UI tests
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PersonalConstraintResult } from "@/lib/api";
import {
  MIDI_14BIT_CC_MAP,
  MIDI_14BIT_MAX,
  encode14BitCc,
  encodeMpeMessage,
  encodePhysicalToMidi14,
  type MidiInputLike,
} from "@/lib/interop/webmidi-controller";
import { MidiInteropPanel } from "./MidiInteropPanel";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("MidiInteropPanel", () => {
  it("shows explicit Safari/unsupported notice and disables connect when Web MIDI is absent", () => {
    render(<MidiInteropPanel midiNavigator={{}} />);
    expect(screen.getByRole("note").textContent).toMatch(/Safari and iOS WebKit/i);
    expect(screen.getByRole("button", { name: "Connect Web MIDI" })).toBeDisabled();
  });

  it("shows Chrome permission-denied fallback guidance when requestMIDIAccess rejects", async () => {
    render(
      <MidiInteropPanel
        midiNavigator={{
          requestMIDIAccess: async () => {
            throw new Error("MIDI permission blocked");
          },
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Connect Web MIDI" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/MIDI permission blocked/);
    });
  });

  it("connects, surfaces safety refusals for unsafe > 3 Hz strobe, displays verified CC14/MPE events, and disconnects cleanly", async () => {
    const input: MidiInputLike = { id: "ctrl-1", name: "Roli Seaboard", onmidimessage: null };
    const onMidiEvent = vi.fn();
    const { unmount } = render(
      <MidiInteropPanel
        onMidiEvent={onMidiEvent}
        midiNavigator={{
          requestMIDIAccess: async () => ({
            inputs: new Map([[input.id, input]]),
            outputs: new Map(),
          }),
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Connect Web MIDI" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Disconnect Web MIDI" })).toBeVisible();
    });
    expect(screen.getByText(/1 input\(s\) · 0 output\(s\)/)).toBeVisible();

    // Unsafe 18 Hz strobe triggers visible safety refusal and NEVER calls onMidiEvent.
    const [badMsb, badLsb] = encode14BitCc(
      0,
      MIDI_14BIT_CC_MAP.visual_strobe_hz,
      Math.round((18 / 60) * MIDI_14BIT_MAX),
    );
    act(() => {
      input.onmidimessage!({ data: badMsb });
      input.onmidimessage!({ data: badLsb });
    });
    expect(screen.getByTestId("midi-safety-refusal").textContent).toMatch(/visual_strobe_hz/);
    expect(onMidiEvent).not.toHaveBeenCalled();

    // Safe 432 Hz carrier and MPE slide update status & invoke callback.
    const [okMsb, okLsb] = encode14BitCc(0, MIDI_14BIT_CC_MAP.carrier_hz, encodePhysicalToMidi14("carrier_hz", 432));
    act(() => {
      input.onmidimessage!({ data: okMsb });
      input.onmidimessage!({ data: okLsb });
    });
    expect(screen.getByRole("status").textContent).toMatch(/CC14 carrier_hz/);
    expect(onMidiEvent).toHaveBeenCalledTimes(1);

    act(() => {
      input.onmidimessage!({ data: encodeMpeMessage({ channel: 2, kind: "slide", note: null, value: 0.75 }) });
    });
    expect(screen.getByRole("status").textContent).toMatch(/MPE ch 3 · slide/);

    // Unmapped CC14 displays raw14 cleanly.
    const [uMsb, uLsb] = encode14BitCc(0, 2, 4096);
    act(() => {
      input.onmidimessage!({ data: uMsb });
      input.onmidimessage!({ data: uLsb });
    });
    expect(screen.getByRole("status").textContent).toMatch(/raw14 = 4096/);

    fireEvent.click(screen.getByRole("button", { name: "Disconnect Web MIDI" }));
    expect(screen.getByRole("button", { name: "Connect Web MIDI" })).toBeVisible();
    unmount();
  });

  it("enforces narrowed PersonalConstraintResult bounds, applies permitted gain to active playback slot, and refuses commands above compiled ceiling", async () => {
    const input: MidiInputLike = { id: "daw-1", name: "DAW Controller", onmidimessage: null };
    const applyGain = vi.fn();
    const compiled = {
      schema: "fluctara.personal-constraint-result.v1",
      constraint_sha256: "9988776655443322",
      modalities: ["audio"],
      compilation: {
        ir: {
          channels: [
            {
              channel_id: "audio.main",
              modality_id: "audio",
              delivery_mode: "live_output",
              qualification_state: "qualified_output",
              limits: [
                { limit_id: "g1", quantity_id: "master_gain", unit_ucum: "1", minimum: 0, maximum: 0.4, certainty: "measured" },
              ],
            },
          ],
        },
      },
    } as unknown as Parameters<typeof MidiInteropPanel>[0]["compiledSession"];

    render(
      <MidiInteropPanel
        compiledSession={compiled}
        activeAudioSlot="session-compiled"
        onApplyPlaybackGain={applyGain}
        midiNavigator={{
          requestMIDIAccess: async () => ({
            inputs: new Map([[input.id, input]]),
            outputs: new Map(),
          }),
        }}
      />,
    );

    expect(screen.getByTestId("midi-envelope-source").textContent).toContain("99887766");
    fireEvent.click(screen.getByRole("button", { name: "Connect Web MIDI" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Disconnect Web MIDI" })).toBeVisible();
    });

    // 1. Permitted command (0.30 <= 0.40) -> applied to session-compiled playback!
    const [okMsb, okLsb] = encode14BitCc(0, MIDI_14BIT_CC_MAP.master_gain, encodePhysicalToMidi14("master_gain", 0.3));
    act(() => {
      input.onmidimessage!({ data: okMsb });
      input.onmidimessage!({ data: okLsb });
    });
    expect(applyGain).toHaveBeenCalledTimes(1);
    expect(applyGain.mock.calls[0][0]).toBeCloseTo(0.3, 2);
    expect(applyGain.mock.calls[0][1]).toBe("session-compiled");
    expect(screen.getByTestId("midi-applied-control").textContent).toContain("session-compiled");

    // 2. Command (0.75) allowed by baseline [0,1] but REFUSED by narrowed compiled envelope [0, 0.40]!
    const [hiMsb, hiLsb] = encode14BitCc(0, MIDI_14BIT_CC_MAP.master_gain, encodePhysicalToMidi14("master_gain", 0.75));
    act(() => {
      input.onmidimessage!({ data: hiMsb });
      input.onmidimessage!({ data: hiLsb });
    });
    expect(applyGain).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("midi-safety-refusal").textContent).toMatch(/master_gain.*\[0, 0\.4\]/);
  });

  it("does not attach MIDI input or statechange listeners if panel unmounts before requestMIDIAccess resolves", async () => {
    const port: MidiInputLike = { id: "nav-in", name: "Nav Synth", onmidimessage: null };
    const access = {
      inputs: new Map([[port.id, port]]),
      outputs: new Map(),
      onstatechange: null as (() => void) | null,
    };
    let resolveAccess!: (a: typeof access) => void;
    const accessPromise = new Promise<typeof access>((res) => {
      resolveAccess = res;
    });

    const { unmount } = render(
      <MidiInteropPanel
        midiNavigator={{ requestMIDIAccess: () => accessPromise }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Connect Web MIDI" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Cancel MIDI Request" })).toBeVisible();
    });

    // Navigate away (unmount) while requestMIDIAccess is still pending, then let it resolve.
    unmount();
    await act(async () => {
      resolveAccess(access);
      await accessPromise;
    });
    expect(port.onmidimessage).toBeNull();
    expect(access.onstatechange).toBeNull();
  });

  it("applies 0.30 and refuses 0.60 on the compiled shared slot when scalar_envelopes caps master_gain at 0.40", async () => {
    const port: MidiInputLike = {
      id: "in-scalar",
      name: "Studio Fader",
      manufacturer: "Test",
      state: "connected",
      onmidimessage: null,
    };
    const applyGain = vi.fn();
    const compiled = {
      schema: "fluctara.personal-constraint-result.v1",
      selected_candidate_id: "cand-scalar-panel",
      programme_id: "alpha-focus",
      programme_version: "1.0.0",
      profile_revision: 1,
      context_revision: 1,
      capability_id: "cap-1",
      capability_revision: 1,
      qualification_id: "qual-1",
      qualification_version: 1,
      compile_at: "2026-11-28T12:00:00Z",
      constraint_sha256: "d".repeat(64),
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

    render(
      <MidiInteropPanel
        compiledSession={compiled}
        activeAudioSlot="session-compiled"
        activeAudioLevelCeiling={0.9}
        onApplyPlaybackGain={applyGain}
        midiNavigator={{
          requestMIDIAccess: async () => ({
            inputs: new Map([["in-scalar", port]]),
            outputs: new Map(),
            onstatechange: null,
          }),
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Connect Web MIDI/i }));
    await waitFor(() => expect(port.onmidimessage).not.toBeNull());

    // Send 14-bit CC 7/39 for master_gain = 0.30 (within scalar envelope [0, 0.40]) -> ALLOWED
    const [msb030, lsb030] = encode14BitCc(
      0,
      MIDI_14BIT_CC_MAP.master_gain,
      encodePhysicalToMidi14("master_gain", 0.3),
    );
    act(() => {
      port.onmidimessage?.({ data: msb030 });
      port.onmidimessage?.({ data: lsb030 });
    });
    expect(applyGain).toHaveBeenCalledTimes(1);
    expect(applyGain.mock.calls[0]?.[0]).toBeCloseTo(0.3, 3);
    expect(applyGain.mock.calls[0]?.[1]).toBe("session-compiled");

    // Send 14-bit CC 7/39 for master_gain = 0.60 (above scalar envelope 0.40, below channel limit 0.90) -> REFUSED
    const [msb060, lsb060] = encode14BitCc(
      0,
      MIDI_14BIT_CC_MAP.master_gain,
      encodePhysicalToMidi14("master_gain", 0.6),
    );
    act(() => {
      port.onmidimessage?.({ data: msb060 });
      port.onmidimessage?.({ data: lsb060 });
    });
    expect(applyGain).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toMatch(/master_gain/i);
  });
});
