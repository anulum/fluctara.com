// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Local audio selection and consent lifecycle
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defaultControls, defaultStudy } from "@/lib/cymatics/contracts";
import { cymaticsMessages } from "@/lib/cymatics/messages";
import { registerLiveSharedAudioSource } from "@/lib/shared-audio-player";
import { AudioFollow } from "./AudioFollow";

const m = cymaticsMessages("en");
const wav = new Uint8Array(readFileSync("tests/fixtures/studio-binaural.wav"));
const file = (name: string) => new File([wav.buffer], name, { type: "audio/wav" });
const blobs = new Set<string>();
let serial = 0;
let motion: EventTarget & { matches: boolean };
beforeEach(() => {
  motion = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => motion);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch");
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => {
    const url = `blob:local-follow-${++serial}`; blobs.add(url); return url;
  }) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn((url: string) => blobs.delete(url)) });
});
afterEach(() => { cleanup(); blobs.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete document.documentElement.dataset.reduceMotion; });

const checkbox = () => screen.getByRole("checkbox", { name: m.consent });
const stubAnalyser = () =>
  ({
    fftSize: 256,
    frequencyBinCount: 128,
    context: { sampleRate: 48_000, currentTime: 1.0, outputLatency: 0.01 },
    connect: vi.fn(),
    disconnect: vi.fn(),
    getFloatFrequencyData: vi.fn((buf: Float32Array) => buf.fill(-80)),
    getFloatTimeDomainData: vi.fn((buf: Float32Array) => buf.fill(0)),
  }) as unknown as AnalyserNode;
const choose = (name: string) => fireEvent.change(screen.getByLabelText(m.audioFile), { target: { files: [file(name)] } });

it("keeps the actual local WAV private and requires deliberate consent without starting transport", async () => {
  const receive = vi.fn();
  const view = render(<AudioFollow base={defaultControls()} m={m} receive={receive} disabled={false} />);
  expect(checkbox()).toBeDisabled();
  choose("first-private.wav");
  await waitFor(() => expect(checkbox()).toBeEnabled());
  expect(screen.getByText("first-private.wav")).toBeVisible();
  expect(document.querySelector("audio")).toHaveAttribute("src", Array.from(blobs)[0]);
  expect(screen.getByRole("button", { name: m.play })).toBeEnabled();
  expect(checkbox()).not.toBeChecked();
  fireEvent.click(checkbox());
  expect(checkbox()).toBeChecked();
  expect(globalThis.fetch).not.toHaveBeenCalled();
  expect(receive).not.toHaveBeenCalled();
  const previous = Array.from(blobs)[0];
  choose("second-private.wav");
  expect(checkbox()).not.toBeChecked();
  expect(blobs.has(previous)).toBe(false);
  expect(blobs.size).toBe(1);
  fireEvent.change(screen.getByLabelText(m.audioFile), { target: { files: [] } });
  expect(document.querySelector("audio")).toBeNull();
  expect(checkbox()).toBeDisabled();
  expect(blobs.size).toBe(0);
  // A language change must not opt the listener into either kind of processing.
  const sk = cymaticsMessages("sk");
  view.rerender(<AudioFollow base={defaultControls()} m={sk} receive={receive} disabled={false} />);
  expect(sk.audioFile).not.toBe(m.audioFile);
  expect(await screen.findByLabelText(sk.audioFile)).toBeInTheDocument();
  for (const name of [m.consent, m.liveFieldConsent]) {
    const box = screen.getByRole("checkbox", { name });
    expect(box.closest('[lang="en"][translate="no"]')).toBeInTheDocument();
    expect(box).not.toBeChecked();
  }
  expect(globalThis.fetch).not.toHaveBeenCalled();
  expect(receive).not.toHaveBeenCalled();
  view.unmount();
});

it("revokes selected consent on app and OS motion changes and never restores it automatically", async () => {
  render(<AudioFollow base={defaultControls()} m={m} receive={vi.fn()} disabled={false} />);
  choose("motion-private.wav");
  await waitFor(() => expect(checkbox()).toBeEnabled());
  fireEvent.click(checkbox());
  await act(async () => { document.documentElement.dataset.reduceMotion = "true"; });
  expect(checkbox()).not.toBeChecked();
  expect(checkbox()).toBeDisabled();
  expect(screen.getByText(m.blocked)).toBeVisible();
  await act(async () => { delete document.documentElement.dataset.reduceMotion; });
  expect(checkbox()).toBeEnabled();
  expect(checkbox()).not.toBeChecked();
  fireEvent.click(checkbox());
  act(() => { motion.matches = true; motion.dispatchEvent(new Event("change")); });
  expect(checkbox()).not.toBeChecked();
  expect(screen.getByRole("button", { name: m.play })).toBeDisabled();
  act(() => { motion.matches = false; motion.dispatchEvent(new Event("change")); });
  expect(checkbox()).not.toBeChecked();
  expect(globalThis.fetch).not.toHaveBeenCalled();
});

it("admits follow only for declared mappings and invalidates consent when controls change", async () => {
  const base = defaultControls();
  const view = render(<AudioFollow base={base} m={m} receive={vi.fn()} disabled={false} />);
  choose("mapping-private.wav");
  await waitFor(() => expect(checkbox()).toBeEnabled());
  fireEvent.click(checkbox());
  for (const kind of ["lissajous", "oscilloscope", "scpn"] as const) {
    view.rerender(<AudioFollow base={{ ...base, study: defaultStudy(kind) }} m={m} receive={vi.fn()} disabled={false} />);
    expect(checkbox()).toBeDisabled();
    expect(checkbox()).not.toBeChecked();
  }
  for (const kind of ["chladni", "faraday", "spectrum"] as const) {
    view.rerender(<AudioFollow base={{ ...base, study: defaultStudy(kind) }} m={m} receive={vi.fn()} disabled={false} />);
    expect(checkbox()).toBeEnabled();
    expect(checkbox()).not.toBeChecked();
  }
  view.rerender(<AudioFollow base={base} m={m} receive={vi.fn()} disabled={true} />);
  expect(screen.getByLabelText(m.audioFile)).toBeDisabled();
  expect(checkbox()).toBeDisabled();
});

it("releases the selected local object URL and subscriptions on unmount", async () => {
  const view = render(<AudioFollow base={defaultControls()} m={m} receive={vi.fn()} disabled={false} />);
  choose("unmount-private.wav");
  await waitFor(() => expect(checkbox()).toBeEnabled());
  view.unmount();
  expect(blobs.size).toBe(0);
  expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith(`blob:local-follow-${serial}`);
  act(() => { motion.dispatchEvent(new Event("change")); });
});

it("allows local 60/120 FPS isoluminant field consent on all studies including SCPN without network calls", async () => {
  const scpnControls = { ...defaultControls(), study: defaultStudy("scpn") };
  render(<AudioFollow base={scpnControls} m={m} receive={vi.fn()} disabled={false} />);
  choose("scpn-local.wav");
  const localBox = screen.getByRole("checkbox", { name: m.liveFieldConsent });
  await waitFor(() => expect(localBox).toBeEnabled());
  expect(checkbox()).toBeDisabled();

  fireEvent.click(localBox);
  expect(localBox).toBeChecked();
  fireEvent.click(localBox);
  expect(localBox).not.toBeChecked();

  const phaseSlider = screen.getByRole("slider", { name: m.phaseOffset });
  fireEvent.change(phaseSlider, { target: { value: "60" } });
  expect(screen.getByText("60°")).toBeVisible();
  expect(globalThis.fetch).not.toHaveBeenCalled();
});

it("forwards a callable AudioClockReader from AudioPlayer to QuadratureFieldCanvas that returns the live Web Audio output clock", async () => {
  const getOutputTimestamp = vi.fn(() => ({ contextTime: 4.25, performanceTime: 1_000 }));
  const mockAnalyser = {
    fftSize: 256,
    frequencyBinCount: 128,
    context: {
      sampleRate: 48_000,
      currentTime: 4.26,
      outputLatency: 0.015,
      getOutputTimestamp,
    },
    connect: vi.fn(),
    disconnect: vi.fn(),
    getFloatFrequencyData: vi.fn((buf: Float32Array) => buf.fill(-80)),
    getFloatTimeDomainData: vi.fn((buf: Float32Array) => buf.fill(0)),
  };
  const gainParam = {
    value: 1,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  };
  const makeGain = () => ({ gain: { ...gainParam }, connect: vi.fn(), disconnect: vi.fn() });
  class MockAudioContext extends EventTarget {
    state = "running";
    sampleRate = 48_000;
    currentTime = 4.26;
    outputLatency = 0.015;
    destination = { maxChannelCount: 2 };
    getOutputTimestamp = getOutputTimestamp;
    resume = vi.fn(async () => undefined);
    close = vi.fn(async () => undefined);
    createMediaElementSource = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
    createChannelSplitter = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
    createChannelMerger = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
    createGain = vi.fn(() => makeGain());
    createAnalyser = vi.fn(() => mockAnalyser);
  }
  vi.stubGlobal("AudioContext", MockAudioContext);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((contextId: string) => {
    if (contextId === "2d") {
      return {
        createImageData: (w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
          width: w,
          height: h,
        }),
        putImageData: vi.fn(),
      } as unknown as CanvasRenderingContext2D;
    }
    return null;
  }) as unknown as typeof HTMLCanvasElement.prototype.getContext);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    Object.defineProperty(this, "paused", { configurable: true, get: () => false });
    Object.defineProperty(this, "ended", { configurable: true, get: () => false });
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  });

  const rafQueue: FrameRequestCallback[] = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    rafQueue.push(cb);
    return rafQueue.length;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);

  const view = render(
    <AudioFollow base={{ ...defaultControls(), study: defaultStudy("chladni") }} m={m} receive={vi.fn()} disabled={false} />,
  );
  choose("clock-locked.wav");
  const localBox = screen.getByRole("checkbox", { name: m.liveFieldConsent });
  await waitFor(() => expect(localBox).toBeEnabled());
  fireEvent.click(localBox);

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: m.play }));
  });

  await waitFor(() => expect(rafQueue.length).toBeGreaterThan(0));
  expect(getOutputTimestamp).not.toHaveBeenCalled();

  act(() => {
    const tick = rafQueue.shift()!;
    tick(1_010);
  });

  // Proves QuadratureFieldCanvas called a live AudioClockReader returning AudioPlayer's snapshot (not null):
  expect(getOutputTimestamp).toHaveBeenCalled();

  // Clearing the file unmounts AudioPlayer, resetting the audio-clock ref cleanly to null:
  fireEvent.change(screen.getByLabelText(m.audioFile), { target: { files: [] } });
  view.unmount();
});

it("binds shared-session follow and PCM consent strictly to playback identity and revokes across stop or replacement", async () => {
  const regA = registerLiveSharedAudioSource({
    slotId: "closedloop-live",
    title: "Closed-loop · 0.1 Hz RSA",
    analyser: stubAnalyser(),
    readClock: () => null,
  });

  const view = render(
    <AudioFollow
      base={{ ...defaultControls(), study: defaultStudy("spectrum") }}
      m={m}
      receive={vi.fn()}
      disabled={false}
    />,
  );
  try {
    const followBox = await screen.findByRole("checkbox", {
      name: /Follow active session audio \(Closed-loop · 0.1 Hz RSA\)/,
    });
    await waitFor(() => expect(followBox).toBeEnabled());
    fireEvent.click(followBox);
    expect(followBox).toBeChecked();

    const localBox = screen.getByRole("checkbox", { name: m.liveFieldConsent });
    const pcmBox = checkbox();
    fireEvent.click(localBox);
    fireEvent.click(pcmBox);
    expect(localBox).toBeChecked();
    expect(pcmBox).toBeChecked();

    // Stopping source A and starting a distinct source B MUST revoke all three opt-ins.
    act(() => {
      regA.unregister();
    });
    expect(screen.queryByRole("checkbox", { name: /Follow active session audio/ })).toBeNull();

    let regB!: ReturnType<typeof registerLiveSharedAudioSource>;
    act(() => {
      regB = registerLiveSharedAudioSource({
        slotId: "closedloop-live",
        title: "Closed-loop · SWS PLAS",
        analyser: stubAnalyser(),
        readClock: () => null,
      });
    });
    try {
      const followBoxB = await screen.findByRole("checkbox", {
        name: /Follow active session audio \(Closed-loop · SWS PLAS\)/,
      });
      expect(followBoxB).not.toBeChecked();
      expect(screen.getByRole("checkbox", { name: m.liveFieldConsent })).not.toBeChecked();
      expect(checkbox()).not.toBeChecked();

      // Re-opt into source B, then replace directly with source C (no intervening null).
      fireEvent.click(followBoxB);
      fireEvent.click(screen.getByRole("checkbox", { name: m.liveFieldConsent }));
      fireEvent.click(checkbox());
      expect(followBoxB).toBeChecked();
      expect(checkbox()).toBeChecked();

      let regC!: ReturnType<typeof registerLiveSharedAudioSource>;
      act(() => {
        regC = registerLiveSharedAudioSource({
          slotId: "closedloop-live",
          title: "Closed-loop · Theta-Gamma PAC",
          analyser: stubAnalyser(),
          readClock: () => null,
        });
      });
      try {
        const followBoxC = await screen.findByRole("checkbox", {
          name: /Follow active session audio \(Closed-loop · Theta-Gamma PAC\)/,
        });
        expect(followBoxC).not.toBeChecked();
        expect(screen.getByRole("checkbox", { name: m.liveFieldConsent })).not.toBeChecked();
        expect(checkbox()).not.toBeChecked();
      } finally {
        act(() => {
          regC.unregister();
        });
      }
    } finally {
      act(() => {
        regB.unregister();
      });
    }
  } finally {
    act(() => {
      regA.unregister();
    });
    view.unmount();
  }
});

it("stops following the shared session when the follow box is cleared, withdrawing the live field and PCM consent", async () => {
  const reg = registerLiveSharedAudioSource({
    slotId: "closedloop-live",
    title: "Closed-loop · 0.1 Hz RSA",
    analyser: stubAnalyser(),
    readClock: () => null,
  });
  const view = render(
    <AudioFollow
      base={{ ...defaultControls(), study: defaultStudy("spectrum") }}
      m={m}
      receive={vi.fn()}
      disabled={false}
    />,
  );
  try {
    const followBox = await screen.findByRole("checkbox", {
      name: /Follow active session audio \(Closed-loop · 0.1 Hz RSA\)/,
    });
    await waitFor(() => expect(followBox).toBeEnabled());
    fireEvent.click(followBox);
    const localBox = screen.getByRole("checkbox", { name: m.liveFieldConsent });
    fireEvent.click(localBox);
    fireEvent.click(checkbox());
    expect(localBox).toBeChecked();
    expect(checkbox()).toBeChecked();
    expect(screen.getByText("Following active session: Closed-loop · 0.1 Hz RSA")).toBeVisible();

    fireEvent.click(followBox);
    expect(followBox).not.toBeChecked();
    expect(screen.queryByText(/Following active session:/)).toBeNull();
    // No local file is chosen, so with the session unfollowed there is no source to consent for.
    expect(localBox).not.toBeChecked();
    expect(localBox).toBeDisabled();
    expect(checkbox()).not.toBeChecked();
    expect(checkbox()).toBeDisabled();
  } finally {
    act(() => {
      reg.unregister();
    });
    view.unmount();
  }
});
