// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the vagal rhythm player
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_VAGAL_VOICE, VAGAL_MODE_INFO, type VagalVoice } from "@/lib/vagal-rhythm";

const live = vi.hoisted(() => ({
  startVagalPlayback: vi.fn(),
  update: vi.fn(),
  stop: vi.fn(),
}));
const generation = vi.hoisted(() => ({ generate: vi.fn(), cancel: vi.fn(), owners: [] as (string | undefined)[] }));
const mixer = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
const passport = vi.hoisted(() => ({ read: vi.fn() }));
const privacy = vi.hoisted(() => ({ privacyConsents: vi.fn() }));

vi.mock("@/lib/vagal-rhythm", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/vagal-rhythm")>()),
  startVagalPlayback: live.startVagalPlayback,
}));
vi.mock("@/lib/audio-generation", () => ({
  AudioGeneration: class {
    constructor(owner?: string) {
      generation.owners.push(owner);
    }
    generate = generation.generate;
    cancel = generation.cancel;
  },
}));
vi.mock("@/lib/mixer", () => ({ downloadBlob: mixer.downloadBlob }));
vi.mock("@/lib/calibration-passport-api", () => ({ calibrationPassportApi: passport }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { ...actual.api, privacyConsents: privacy.privacyConsents } };
});
vi.mock("@/components/AudioPlayer", () => ({
  AudioPlayer: ({ src, levelCeiling, mediaTitle }: { src: string; levelCeiling?: number; mediaTitle?: string }) => (
    <div data-testid="rendered-audio" data-level-ceiling={levelCeiling} data-media-title={mediaTitle}>{src}</div>
  ),
}));

import { fullPassport } from "@/components/calibration/calibration-fixtures";
import { renderedAudio } from "@/lib/audio-resources";
import { announceWithdrawal } from "@/lib/privacy-choice";
import { parsePassport } from "@/lib/calibration-passport-contracts";
import { VAGUS_GENERATOR_PATH, VagalPlayer } from "./VagalPlayer";

const wav = (text: string, headers: Record<string, string> = {}) => renderedAudio(new Blob([text], { type: "audio/wav" }), new Headers(headers));

function fakeContext(state: AudioContextState = "suspended", maxChannelCount = 2) {
  return Object.assign(new EventTarget(), {
    state: state as string,
    destination: { maxChannelCount },
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  });
}

function mount(context = fakeContext()) {
  const factory = vi.fn(() => context as unknown as AudioContext);
  const view = render(<VagalPlayer owner="owner-1" contextFactory={factory} />);
  return { ...view, context, factory };
}

const carrierInput = () => screen.getByLabelText("Carrier frequency in hertz") as HTMLInputElement;
const earText = () => screen.getByTestId("ear-frequencies").textContent;
const lastVoice = (): VagalVoice => live.update.mock.calls.at(-1)![0];

let urls = 0;
beforeEach(() => {
  live.update.mockReset();
  live.stop.mockReset().mockResolvedValue(undefined);
  live.startVagalPlayback.mockReset().mockResolvedValue({ update: live.update, stop: live.stop });
  generation.generate.mockReset();
  generation.cancel.mockReset();
  generation.owners = [];
  mixer.downloadBlob.mockReset();
  passport.read.mockReset().mockResolvedValue(null);
  privacy.privacyConsents.mockReset().mockResolvedValue([]);
  urls = 0;
  vi.stubGlobal("URL", Object.assign(URL, {
    createObjectURL: vi.fn(() => `blob:render-${++urls}`),
    revokeObjectURL: vi.fn(),
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("VagalPlayer settings", () => {
  it("starts on amplitude modulation of 432 Hz at 1 Hz", () => {
    mount();
    expect(screen.getByRole("radio", { name: /Low frequency/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Amplitude modulation/ })).toBeChecked();
    expect(carrierInput().value).toBe("432");
    expect(earText()).toBe("Both ears 432 Hz · loudness pulsing at 1 Hz");
    expect(screen.queryByText(/Headphones required/)).toBeNull();
    expect(generation.owners).toEqual(["owner-1"]);
  });

  it("steps, slides, types and resets the carrier in whole hertz inside 100–600 Hz", () => {
    mount();
    fireEvent.click(screen.getByLabelText("Raise carrier by 1 Hz"));
    expect(carrierInput().value).toBe("433");
    fireEvent.click(screen.getByLabelText("Lower carrier by 1 Hz"));
    fireEvent.click(screen.getByLabelText("Lower carrier by 1 Hz"));
    expect(earText()).toContain("431 Hz");
    fireEvent.change(screen.getByLabelText("Carrier frequency slider"), { target: { value: "250" } });
    expect(carrierInput().value).toBe("250");
    fireEvent.change(carrierInput(), { target: { value: "5" } });
    expect(carrierInput().value).toBe("5");
    expect(earText()).toContain("250 Hz");
    fireEvent.change(carrierInput(), { target: { value: "550" } });
    expect(earText()).toContain("550 Hz");
    fireEvent.change(carrierInput(), { target: { value: "700" } });
    fireEvent.blur(carrierInput());
    expect(carrierInput().value).toBe("600");
    fireEvent.change(carrierInput(), { target: { value: " " } });
    fireEvent.blur(carrierInput());
    expect(carrierInput().value).toBe("600");
    fireEvent.change(carrierInput(), { target: { value: "150.5" } });
    expect(earText()).toContain("600 Hz");
    fireEvent.click(screen.getByRole("button", { name: "Reset to 432 Hz" }));
    expect(carrierInput().value).toBe("432");
  });

  it("shows each ear's tone and the headphone requirement for binaural delivery", () => {
    mount();
    fireEvent.click(screen.getByRole("radio", { name: /Binaural/ }));
    fireEvent.click(screen.getByRole("radio", { name: /Anti-inflammatory/ }));
    expect(earText()).toBe("Left 432 Hz · Right 442 Hz · difference 10 Hz");
    expect(screen.getByText(/Headphones required/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Anti-stress/ }));
    expect(earText()).toBe("Left 432 Hz · Right 457 ± 1.5 Hz · difference 25 ± 1.5 Hz");
  });

  it("keeps the duration between 1 and 60 whole minutes", () => {
    mount();
    const duration = screen.getByLabelText("Duration (minutes)") as HTMLInputElement;
    for (const [typed, kept] of [["0", "1"], ["90", "60"], ["abc", "1"], ["12.4", "12"]]) {
      fireEvent.change(duration, { target: { value: typed } });
      expect(duration.value).toBe(kept);
    }
    expect(screen.getByRole("button", { name: "Render 12 min WAV" })).toBeInTheDocument();
  });
});

describe("VagalPlayer live playback", () => {
  it("resumes the context, starts the voice with the fade and applies every change live", async () => {
    const { context, factory } = mount();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    expect(context.resume).toHaveBeenCalledOnce();
    expect(live.startVagalPlayback).toHaveBeenCalledWith(context, expect.objectContaining({ carrierHz: 432 }), { fadeSeconds: 5 });
    expect(screen.getByRole("timer")).toHaveTextContent("0:00 / 10:00");
    fireEvent.click(screen.getByRole("radio", { name: /Binaural/ }));
    expect(lastVoice()).toMatchObject({ delivery: "binaural" });
    fireEvent.change(screen.getByLabelText("Intensity"), { target: { value: "80" } });
    expect(lastVoice()).toMatchObject({ intensity: 0.8 });
    expect(screen.getByText("Intensity 80 %")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "30" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Stop" })));
    expect(live.stop).toHaveBeenCalledWith(30);
    expect(screen.getByRole("button", { name: "Play live" })).toBeEnabled();
    context.state = "running";
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    expect(factory).toHaveBeenCalledOnce();
    expect(context.resume).toHaveBeenCalledOnce();
  });

  it("applies settings changed while the worklet loads", async () => {
    let started!: (value: unknown) => void;
    live.startVagalPlayback.mockReturnValueOnce(new Promise((resolve) => { started = resolve; }));
    mount(fakeContext("running"));
    fireEvent.click(screen.getByRole("button", { name: "Play live" }));
    expect(await screen.findByRole("button", { name: "Starting…" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Raise carrier by 1 Hz"));
    await act(async () => started({ update: live.update, stop: live.stop }));
    expect(lastVoice()).toMatchObject({ carrierHz: 433 });
  });

  it("shows the fade-out while stopping", async () => {
    let stopped!: () => void;
    live.stop.mockReturnValueOnce(new Promise<void>((resolve) => { stopped = resolve; }));
    mount();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByRole("button", { name: "Fading out…" })).toBeDisabled();
    await act(async () => stopped());
    expect(screen.getByRole("button", { name: "Play live" })).toBeEnabled();
  });

  it("ends the session so the fade-out finishes at the chosen duration", async () => {
    vi.useFakeTimers();
    mount();
    fireEvent.change(screen.getByLabelText("Duration (minutes)"), { target: { value: "1" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    await act(async () => vi.advanceTimersByTime(54_750));
    expect(live.stop).not.toHaveBeenCalled();
    expect(screen.getByRole("timer")).toHaveTextContent("0:54 / 1:00");
    await act(async () => vi.advanceTimersByTime(500));
    expect(live.stop).toHaveBeenCalledExactlyOnceWith(5);
    await act(async () => vi.advanceTimersByTime(1000));
    expect(live.stop).toHaveBeenCalledOnce();
  });

  it("reports a failed start, including non-Error failures", async () => {
    live.startVagalPlayback.mockRejectedValueOnce(new Error("AudioWorklet is missing")).mockRejectedValueOnce("broken");
    mount();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    expect(screen.getByRole("alert")).toHaveTextContent("AudioWorklet is missing");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    expect(screen.getByRole("alert")).toHaveTextContent("Live playback could not start.");
  });

  it("explains a browser without Web Audio", async () => {
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", undefined);
    render(<VagalPlayer owner="owner-1" />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    expect(screen.getByRole("alert")).toHaveTextContent("This browser cannot play live audio.");
  });

  it("creates a standard or prefixed audio context by default", async () => {
    const created: string[] = [];
    vi.stubGlobal("AudioContext", undefined);
    vi.stubGlobal("webkitAudioContext", class { state = "running"; close = vi.fn(); constructor() { created.push("webkit"); } });
    const first = render(<VagalPlayer owner="owner-1" />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    first.unmount();
    vi.stubGlobal("AudioContext", class { state = "running"; close = vi.fn(); constructor() { created.push("standard"); } });
    render(<VagalPlayer owner="owner-1" />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    expect(created).toEqual(["webkit", "standard"]);
  });

  it("stops the voice, closes the context and cancels waiting when it unmounts", async () => {
    const { context, unmount } = mount();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    unmount();
    expect(live.stop).toHaveBeenCalledWith(0.05);
    expect(context.close).toHaveBeenCalledOnce();
    expect(generation.cancel).toHaveBeenCalledOnce();
  });

  it("warns when binaural delivery runs on a single-channel mono destination", async () => {
    mount(fakeContext("running", 1));
    fireEvent.click(screen.getByRole("radio", { name: /Binaural/ }));
    expect(screen.queryByTestId("mono-destination-warning")).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    expect(screen.getByTestId("mono-destination-warning")).toHaveTextContent(
      "Mono audio output detected",
    );
  });
});

describe("VagalPlayer rendering", () => {
  it("renders the current voice through the queue, shows progress and offers the file", async () => {
    let finish!: (blob: Blob) => void;
    generation.generate.mockImplementationOnce((_path, _body, _signal, onProgress) => {
      onProgress({ operation: "a".repeat(32), state: "queued", queuedAhead: 2 });
      return new Promise((resolve) => { finish = resolve; });
    });
    const { unmount } = mount();
    fireEvent.click(screen.getByRole("radio", { name: /Binaural/ }));
    fireEvent.click(screen.getByLabelText("Raise carrier by 1 Hz"));
    fireEvent.click(screen.getByRole("button", { name: "Render 10 min WAV" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Queued · 2 renders ahead…");
    expect(generation.generate).toHaveBeenCalledWith(
      VAGUS_GENERATOR_PATH,
      { duration_s: 600, mode: "low_frequency", intensity: 0.5, carrier_hz: 433, delivery: "binaural" },
      expect.any(AbortSignal),
      expect.any(Function),
    );
    const blob = wav("wav");
    await act(async () => finish(blob));
    expect(screen.getByTestId("rendered-audio")).toHaveTextContent("blob:render-1");
    expect(screen.getByTestId("rendered-audio")).toHaveAttribute("data-media-title", "Rendered vagal rhythm");
    expect(screen.getByText("vagus_low_frequency_433hz_binaural_600s.wav")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download WAV" }));
    expect(mixer.downloadBlob).toHaveBeenCalledWith(blob, "vagus_low_frequency_433hz_binaural_600s.wav");
    generation.generate.mockResolvedValueOnce(wav("again"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Render 10 min WAV" })));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:render-1");
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:render-2");
  });

  it("caps the rendered rhythm at a chosen level above the listener's threshold", async () => {
    passport.read.mockResolvedValueOnce(parsePassport(fullPassport()));
    privacy.privacyConsents.mockResolvedValueOnce([{ purpose_id: "PUR-PERSONALISE", granted: true, state: "granted" }]);
    generation.generate.mockResolvedValueOnce(wav("wav", { "X-Fluctara-Carrier-Hz": "432", "X-Fluctara-Carrier-Level-dBFS": "-6.00" }));
    mount();
    await act(async () => {});
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Render 10 min WAV" })));
    expect(screen.getByTestId("rendered-audio").dataset.levelCeiling).toBe("1");
    fireEvent.click(screen.getByRole("checkbox", { name: /I am listening on studio headphones/ }));
    fireEvent.click(screen.getByRole("radio", { name: "20 dB" }));
    // −60 dBFS + 20 dB = −40 dBFS against −6 dBFS: 34 dB of cut.
    expect(Number(screen.getByTestId("rendered-audio").dataset.levelCeiling)).toBeCloseTo(10 ** (-34 / 20), 12);
    // The C3 browser test covers the shared withdrawal path. This fixture supplies
    // a tonal render and exposes the actual ceiling passed to the player.
    const prior = screen.getByTestId("rendered-audio");
    announceWithdrawal("PUR-PERSONALISE");
    await waitFor(() => expect(prior).not.toBeInTheDocument());
    expect(screen.getByTestId("rendered-audio").dataset.levelCeiling).toBe("1");
    expect(screen.queryByRole("radio", { name: "20 dB" })).toBeNull();
  });

  it("reports render failures and stays quiet when the user stops waiting", async () => {
    generation.generate.mockRejectedValueOnce(new Error("Audio generation failed (503)")).mockRejectedValueOnce(42);
    mount();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Render 10 min WAV" })));
    expect(screen.getByRole("alert")).toHaveTextContent("Audio generation failed (503)");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Render 10 min WAV" })));
    expect(screen.getByRole("alert")).toHaveTextContent("The render failed.");
    generation.generate.mockImplementationOnce((_path, _body, signal: AbortSignal) =>
      new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("stopped", "AbortError")))));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Render 10 min WAV" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Stop waiting" })));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Render 10 min WAV" })).toBeEnabled();
  });
});

describe("VagalPlayer on the lock screen", () => {
  type Handler = ((details: MediaSessionActionDetails) => void) | null;

  function installSession() {
    const handlers = new Map<string, Handler>();
    const session = {
      metadata: null as { init: MediaMetadataInit } | null,
      playbackState: "none" as MediaSessionPlaybackState,
      setActionHandler: (action: string, handler: Handler) => {
        handlers.set(action, handler);
      },
      setPositionState: vi.fn(),
    };
    Object.defineProperty(navigator, "mediaSession", { configurable: true, value: session });
    vi.stubGlobal("MediaMetadata", class { constructor(readonly init: MediaMetadataInit) {} });
    const fire = (action: string) => handlers.get(action)?.({ action } as MediaSessionActionDetails);
    return { session, handlers, fire };
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, "mediaSession");
    Reflect.deleteProperty(navigator, "audioSession");
  });

  it("fades a live voice out from the lock screen and offers no pause or seek it cannot honour", async () => {
    const { session, handlers, fire } = installSession();
    const audioSession = { type: "auto" };
    Object.defineProperty(navigator, "audioSession", { configurable: true, value: audioSession });
    const { context } = mount();
    const move = (state: string) => {
      context.state = state;
      context.dispatchEvent(new Event("statechange"));
    };
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    expect(audioSession.type).toBe("playback");
    expect(session.metadata?.init.title).toBe(`Vagal rhythm · ${VAGAL_MODE_INFO[DEFAULT_VAGAL_VOICE.mode].label}`);
    expect(session.playbackState).toBe("playing");
    expect(handlers.get("play")).toBeNull();
    expect(handlers.get("seekto")).toBeNull();
    move("interrupted");
    move("suspended");
    expect(context.resume).toHaveBeenCalledTimes(2);
    await act(async () => fire("pause"));
    expect(live.stop).toHaveBeenCalledWith(5);
    expect(session.metadata).toBeNull();
    move("interrupted");
    move("suspended");
    expect(context.resume).toHaveBeenCalledTimes(2);
  });

  it("stops a live voice from the lock screen's stop and stops watching on unmount", async () => {
    const { fire } = installSession();
    const { context, unmount } = mount();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
    await act(async () => fire("stop"));
    expect(live.stop).toHaveBeenCalledWith(5);
    unmount();
    context.state = "interrupted";
    context.dispatchEvent(new Event("statechange"));
    context.state = "suspended";
    context.dispatchEvent(new Event("statechange"));
    expect(context.resume).toHaveBeenCalledOnce();
  });

  it("exposes the secondary-sink 25–80 Hz tactile stem panel only where AudioContext.setSinkId exists", async () => {
    mount();
    expect(screen.queryByRole("heading", { name: /Body-worn tactile stem/ })).toBeNull();
    cleanup();

    const secondarySetSink = vi.fn().mockResolvedValue(undefined);
    class SinkAudioContext {
      state = "running";
      currentTime = 0;
      destination = { maxChannelCount: 2 };
      setSinkId(id: string) {
        return secondarySetSink(id);
      }
      resume() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
      createOscillator() {
        return {
          type: "sine",
          frequency: { value: 50, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
      }
      createGain() {
        return {
          gain: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() },
          connect: vi.fn(),
        };
      }
      createBiquadFilter() {
        return {
          type: "lowpass",
          frequency: { value: 80 },
          Q: { value: 0.707 },
          connect: vi.fn(),
        };
      }
    }
    vi.stubGlobal("AudioContext", SinkAudioContext);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        enumerateDevices: async () => [
          { kind: "audiooutput", deviceId: "default", label: "Headphones" },
          { kind: "audiooutput", deviceId: "shaker-vagal", label: "Vagal Bass Shaker" },
        ],
      },
    });
    try {
      const { factory } = mount();
      expect(await screen.findByRole("option", { name: "Vagal Bass Shaker" })).toBeInTheDocument();
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play live" })));
      expect(factory).toHaveBeenCalledOnce();
      expect(secondarySetSink).not.toHaveBeenCalled();

      for (const box of screen.getAllByRole("checkbox")) {
        fireEvent.click(box);
      }
      await act(async () =>
        fireEvent.click(screen.getByRole("button", { name: "Start tactile stem" })),
      );
      expect(secondarySetSink).toHaveBeenCalledWith("shaker-vagal");
    } finally {
      Reflect.deleteProperty(navigator, "mediaDevices");
    }
  });
});
