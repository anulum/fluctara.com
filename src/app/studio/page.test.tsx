// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the audio studio screen
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const genMock = vi.hoisted(() => ({ generateAudio: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/studio",
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: authState.user, logout: vi.fn() }) }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/generators", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/generators")>();
  return { ...actual, generateAudio: genMock.generateAudio };
});

import StudioPage from "./page";

class FakeAudio {
  onended: (() => void) | null = null;
  play = vi.fn().mockResolvedValue(undefined);
  pause = vi.fn();
  constructor(public src: string) {}
}

const BINAURAL_DEFAULTS = {
  carrier_hz: 400,
  beat_hz: 10,
  amplitude: 0.8,
  phase_offset: 0,
  duration_s: 30,
  sample_rate: 44100,
  bit_depth: 16,
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  genMock.generateAudio.mockResolvedValue(new Blob(["wav"]));
  global.URL.createObjectURL = vi.fn(() => "blob:x");
  global.URL.revokeObjectURL = vi.fn();
  vi.stubGlobal("Audio", FakeAudio);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  genMock.generateAudio.mockReset();
});

describe("StudioPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<StudioPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("generates and plays the default binaural generator", async () => {
    const user = userEvent.setup();
    render(<StudioPage />);
    await user.click(screen.getByRole("button", { name: "Generate & play" }));
    expect(genMock.generateAudio).toHaveBeenCalledWith("binaural", BINAURAL_DEFAULTS);
    expect(await screen.findByText("Playing")).toBeInTheDocument();
  });

  it("switches generator and resets parameters", async () => {
    const user = userEvent.setup();
    render(<StudioPage />);
    await user.click(screen.getByRole("button", { name: "Noise" }));
    await user.click(screen.getByRole("button", { name: "Generate & play" }));
    expect(genMock.generateAudio).toHaveBeenCalledWith("noise", {
      color: "pink",
      amplitude: 0.3,
      seed: 42,
      duration_s: 30,
      sample_rate: 44100,
      bit_depth: 16,
    });
  });

  it("sends edited parameter values", async () => {
    const user = userEvent.setup();
    render(<StudioPage />);
    fireEvent.change(screen.getByLabelText("Carrier (Hz)"), { target: { value: "220" } });
    await user.click(screen.getByRole("button", { name: "Generate & play" }));
    expect(genMock.generateAudio).toHaveBeenCalledWith(
      "binaural",
      expect.objectContaining({ carrier_hz: 220 }),
    );
  });

  it("changes a select parameter", async () => {
    const user = userEvent.setup();
    render(<StudioPage />);
    await user.click(screen.getByRole("button", { name: "Noise" }));
    await user.selectOptions(screen.getByLabelText("Colour"), "brown");
    await user.click(screen.getByRole("button", { name: "Generate & play" }));
    expect(genMock.generateAudio).toHaveBeenCalledWith(
      "noise",
      expect.objectContaining({ color: "brown" }),
    );
  });

  it("floors cleared numeric fields to their minimum", async () => {
    const user = userEvent.setup();
    render(<StudioPage />);
    fireEvent.change(screen.getByLabelText("Carrier (Hz)"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Duration (s)"), { target: { value: "" } });
    await user.click(screen.getByRole("button", { name: "Generate & play" }));
    expect(genMock.generateAudio).toHaveBeenCalledWith(
      "binaural",
      expect.objectContaining({ carrier_hz: 0, duration_s: 1 }),
    );
  });

  it("renders at the selected quality", async () => {
    const user = userEvent.setup();
    render(<StudioPage />);
    await user.selectOptions(screen.getByLabelText("Quality"), "Max");
    await user.click(screen.getByRole("button", { name: "Generate & play" }));
    expect(genMock.generateAudio).toHaveBeenCalledWith(
      "binaural",
      expect.objectContaining({ sample_rate: 192000, bit_depth: 32 }),
    );
  });

  it("shows an error when generation fails", async () => {
    genMock.generateAudio.mockRejectedValue(new Error("Audio generation failed (500)"));
    const user = userEvent.setup();
    render(<StudioPage />);
    await user.click(screen.getByRole("button", { name: "Generate & play" }));
    expect(await screen.findByText(/Audio generation failed/)).toBeInTheDocument();
  });

  it("stops playback", async () => {
    const user = userEvent.setup();
    render(<StudioPage />);
    await user.click(screen.getByRole("button", { name: "Generate & play" }));
    expect(await screen.findByText("Playing")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByText("Ready")).toBeInTheDocument();
  });
});
