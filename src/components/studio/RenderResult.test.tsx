// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Explicit audition and provenance presentation
import { cleanup, render, screen } from "@testing-library/react";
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
