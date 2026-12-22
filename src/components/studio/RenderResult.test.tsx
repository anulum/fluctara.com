// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Explicit audition and provenance presentation
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { settlePage } from "../../../tests/settle-page";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defaultParams, GENERATORS, QUALITY_PRESETS } from "@/lib/generators";
import { inspectStudioAudio, loadGeneratorConstraints, prepareStudioRequest } from "@/lib/studio-request";
import { studioAudio, studioTransport } from "./test-fixtures";
import { RenderResult } from "./RenderResult";
beforeEach(() => { studioTransport(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** Show inspected native format and frozen request; audition requires the Play control. */
it("offers an explicit audition and request-named download", async () => {
  const request = await prepareStudioRequest(GENERATORS[0], defaultParams(GENERATORS[0]), "0.1", QUALITY_PRESETS[0], await loadGeneratorConstraints(new AbortController().signal), 7);
  render(<RenderResult src="blob:fixture" request={request} audio={await inspectStudioAudio(studioAudio(), request)} />);
  expect(screen.getByRole("heading")).toHaveTextContent("Binaural · revision 7");
  expect(screen.getByText("0.100 s · 44100 Hz · 16-bit · 2 channels")).toBeVisible();
  expect(document.querySelector("audio")).not.toHaveAttribute("autoplay");
  expect(screen.getByRole("button", { name: "Play" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Download WAV" })).toHaveAttribute("download", `fluctara-binaural-${request.digest.slice(0, 12)}.wav`);
});

/** Array settings such as a saved chaos initial state are shown as exact JSON, not joined text. */
it("shows array render settings as JSON", async () => {
  const chaos = GENERATORS.find((generator) => generator.endpoint === "chaos")!;
  const constraints = await loadGeneratorConstraints(new AbortController().signal);
  const prepared = await prepareStudioRequest(chaos, defaultParams(chaos), "0.1", QUALITY_PRESETS[0], constraints, 2);
  const request = { ...prepared, body: { ...prepared.body, initial_state: [0.1, -2, 3.25] as const } };
  render(<RenderResult src="blob:fixture" request={request} audio={await inspectStudioAudio(studioAudio(), request)} />);
  expect(screen.getByText("initial_state").nextElementSibling).toHaveTextContent("[0.1,-2,3.25]");
});

/** Tactile stem panel is globalised onto /studio RenderResult when a 4+ ch or setSinkId device exists. */
it("mounts the somatic tactile stem screening controls on Studio renders when supported", async () => {
  const origMedia = navigator.mediaDevices;
  const origAC = globalThis.AudioContext;
  class FakeAudioContext {
    destination = { maxChannelCount: 4 };
    setSinkId() { return Promise.resolve(); }
    close = vi.fn().mockResolvedValue(undefined);
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      enumerateDevices: vi.fn().mockResolvedValue([
        { kind: "audiooutput", deviceId: "shaker-usb", label: "Studio Bass Shaker" },
      ]),
    },
  });
  try {
    const request = await prepareStudioRequest(
      GENERATORS[0],
      defaultParams(GENERATORS[0]),
      "0.1",
      QUALITY_PRESETS[0],
      await loadGeneratorConstraints(new AbortController().signal),
      9,
    );
    render(
      <RenderResult
        src="blob:fixture"
        request={request}
        audio={await inspectStudioAudio(studioAudio(), request)}
      />,
    );
    expect(screen.getByRole("heading", { name: /Body-worn tactile stem/i })).toBeVisible();
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Start tactile stem" })).toBeDisabled();
    const audioEl = document.querySelector("audio")!;
    fireEvent.play(audioEl);
    fireEvent.pause(audioEl);
    fireEvent.play(audioEl);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    fireEvent.play(audioEl);
    fireEvent.ended(audioEl);
    await settlePage();
  } finally {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: origMedia });
    vi.stubGlobal("AudioContext", origAC);
  }
});
