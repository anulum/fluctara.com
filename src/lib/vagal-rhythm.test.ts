// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for vagal rhythm voices, render requests and live playback control
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CARRIER_MAX_HZ,
  CARRIER_MIN_HZ,
  DEFAULT_CARRIER_HZ,
  DEFAULT_VAGAL_VOICE,
  VAGAL_DELIVERIES,
  VAGAL_MODES,
  VAGAL_MODE_INFO,
  clampCarrierHz,
  earFrequencies,
  startVagalPlayback,
  vagalRenderRequest,
  type VagalVoice,
} from "./vagal-rhythm";

const voice = (overrides: Partial<VagalVoice> = {}): VagalVoice => ({ ...DEFAULT_VAGAL_VOICE, ...overrides });

describe("vagal voice definitions", () => {
  it("publishes the server's modes, deliveries and carrier range", () => {
    expect(VAGAL_MODES).toEqual(["ssp_inspired", "low_frequency", "anti_stress", "anti_inflammatory"]);
    expect(VAGAL_DELIVERIES).toEqual(["amplitude_modulation", "binaural"]);
    expect([CARRIER_MIN_HZ, DEFAULT_CARRIER_HZ, CARRIER_MAX_HZ]).toEqual([100, 432, 600]);
    expect(VAGAL_MODES.map((mode) => VAGAL_MODE_INFO[mode].rhythmHz)).toEqual([0.1, 1, 25, 10]);
    expect(DEFAULT_VAGAL_VOICE).toEqual({ mode: "low_frequency", delivery: "amplitude_modulation", carrierHz: 432, intensity: 0.5 });
  });

  it("rounds carriers to whole hertz inside the range", () => {
    expect([clampCarrierHz(99), clampCarrierHz(601), clampCarrierHz(431.5), clampCarrierHz(250.2)]).toEqual([100, 600, 432, 250]);
    expect(clampCarrierHz(Number.NaN)).toBe(DEFAULT_CARRIER_HZ);
  });

  it("raises the right ear by the rhythm only in binaural delivery", () => {
    expect(earFrequencies(voice({ carrierHz: 432, mode: "anti_inflammatory" }))).toEqual({ leftHz: 432, rightHz: 432 });
    expect(earFrequencies(voice({ carrierHz: 432, mode: "anti_inflammatory", delivery: "binaural" }))).toEqual({ leftHz: 432, rightHz: 442 });
    expect(earFrequencies(voice({ carrierHz: 200, mode: "anti_stress", delivery: "binaural" }))).toEqual({ leftHz: 200, rightHz: 225 });
  });
});

describe("vagalRenderRequest", () => {
  it("builds the generate body with a whole-hertz carrier", () => {
    expect(vagalRenderRequest(voice({ carrierHz: 250.4, delivery: "binaural", intensity: 0.7 }), 600)).toEqual({
      duration_s: 600,
      mode: "low_frequency",
      intensity: 0.7,
      carrier_hz: 250,
      delivery: "binaural",
    });
  });

  it("refuses durations and intensities the server would reject", () => {
    for (const duration of [0, -1, 3600.5, Number.NaN]) {
      expect(() => vagalRenderRequest(voice(), duration)).toThrow(RangeError);
    }
    for (const intensity of [0, 1.01, Number.NaN]) {
      expect(() => vagalRenderRequest(voice({ intensity }), 60)).toThrow("intensity");
    }
    expect(vagalRenderRequest(voice({ intensity: 1 }), 3600)).toMatchObject({ duration_s: 3600, intensity: 1 });
  });
});

class FakePort {
  messages: unknown[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  postMessage(message: unknown) {
    this.messages.push(message);
  }
  emit(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
}

class FakeNode {
  static created: FakeNode[] = [];
  port = new FakePort();
  connected: unknown[] = [];
  disconnected = 0;
  constructor(public context: unknown, public name: string, public options: AudioWorkletNodeOptions) {
    FakeNode.created.push(this);
  }
  connect(destination: unknown) {
    this.connected.push(destination);
  }
  disconnect() {
    this.disconnected += 1;
  }
}

function fakeContext(addModule = vi.fn().mockResolvedValue(undefined)) {
  return { audioWorklet: { addModule }, destination: { kind: "speakers" } } as unknown as BaseAudioContext & {
    audioWorklet: { addModule: typeof addModule };
  };
}

describe("startVagalPlayback", () => {
  afterEach(() => {
    FakeNode.created = [];
    vi.unstubAllGlobals();
  });

  it("loads the worklet once per context and starts a stereo voice on the output", async () => {
    vi.stubGlobal("AudioWorkletNode", FakeNode);
    const context = fakeContext();
    const first = voice({ carrierHz: 300 });
    await startVagalPlayback(context, first, { fadeSeconds: 5 });
    await startVagalPlayback(context, first);
    expect(context.audioWorklet.addModule).toHaveBeenCalledTimes(1);
    expect(context.audioWorklet.addModule).toHaveBeenCalledWith("/vagal-worklet.js");
    const [node] = FakeNode.created;
    expect(node.name).toBe("fluctara-vagal-rhythm-v1");
    expect(node.options).toEqual({
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: { voice: first, fadeSeconds: 5 },
    });
    expect(node.options.processorOptions.voice).not.toBe(first);
    expect(node.connected).toEqual([context.destination]);
  });

  it("connects to a supplied destination, forwards updates and stops after the worklet reports silence", async () => {
    vi.stubGlobal("AudioWorkletNode", FakeNode);
    const destination = { kind: "analyser" } as unknown as AudioNode;
    const playback = await startVagalPlayback(fakeContext(), voice(), { destination });
    const [node] = FakeNode.created;
    expect(node.connected).toEqual([destination]);
    playback.update(voice({ delivery: "binaural" }));
    const stopped = playback.stop(3);
    expect(playback.stop(9)).toBe(stopped);
    playback.update(voice({ carrierHz: 500 }));
    expect(node.port.messages).toEqual([
      { type: "voice", voice: voice({ delivery: "binaural" }) },
      { type: "stop", fadeSeconds: 3 },
    ]);
    let settled = false;
    void stopped.then(() => {
      settled = true;
    });
    node.port.emit({ type: "level" });
    node.port.emit(null);
    await Promise.resolve();
    expect(settled).toBe(false);
    node.port.emit({ type: "stopped", frame: 10 });
    await stopped;
    expect(node.disconnected).toBe(1);
  });

  it("explains a browser without AudioWorklet and retries a failed module load", async () => {
    await expect(startVagalPlayback({} as BaseAudioContext, voice())).rejects.toThrow("AudioWorklet is missing");
    vi.stubGlobal("AudioWorkletNode", FakeNode);
    const addModule = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const context = fakeContext(addModule);
    await expect(startVagalPlayback(context, voice())).rejects.toThrow("offline");
    await expect(startVagalPlayback(context, voice())).resolves.toBeDefined();
    expect(addModule).toHaveBeenCalledTimes(2);
  });
});
