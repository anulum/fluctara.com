// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the Sound Presets screen and legacy route implementation
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Preset } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  listPresets: vi.fn(),
  createPreset: vi.fn(),
  deletePreset: vi.fn(),
}));
const genMock = vi.hoisted(() => ({ generateAudio: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/AudioPlayer", () => ({
  AudioPlayer: ({ src }: { src: string | null }) => <div data-testid="player">{src}</div>,
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});
vi.mock("@/lib/generators", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/generators")>();
  return { ...actual, generateAudio: genMock.generateAudio };
});

import SoundPresetsPage from "./page";

function preset(over: Partial<Preset>): Preset {
  return {
    preset_id: "p1",
    name: "Focus",
    description: "",
    category: "focus",
    beat_frequency: 14,
    carrier_frequency: 440,
    duration_min: 20,
    modulation_depth: 0.8,
    tags: [],
    created_by: "1",
    ...over,
  };
}

const SYSTEM = preset({ preset_id: "b1", name: "Deep Relaxation", created_by: "system" });
const MINE = preset({ preset_id: "p1", name: "Focus", created_by: "1" });

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.listPresets.mockResolvedValue({ presets: [SYSTEM, MINE] });
  apiMock.createPreset.mockResolvedValue(preset({ preset_id: "p2", name: "New" }));
  apiMock.deletePreset.mockResolvedValue({ status: "deleted" });
  genMock.generateAudio.mockResolvedValue(new Blob(["wav"]));
  global.URL.createObjectURL = vi.fn(() => "blob:preview");
  global.URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  apiMock.listPresets.mockReset();
  genMock.generateAudio.mockReset();
});

describe("SoundPresetsPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<SoundPresetsPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration before redirecting an unresolved session", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<SoundPresetsPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("lists only the user's own sound presets", async () => {
    render(<SoundPresetsPage />);
    expect(await screen.findByText("Focus")).toBeInTheDocument();
    expect(screen.queryByText("Deep Relaxation")).not.toBeInTheDocument();
  });

  it("shows an empty state when the user has no sound presets", async () => {
    apiMock.listPresets.mockResolvedValue({ presets: [SYSTEM] });
    render(<SoundPresetsPage />);
    expect(await screen.findByText("No saved sound presets yet.")).toBeInTheDocument();
  });

  it("disables save until a name is entered", async () => {
    render(<SoundPresetsPage />);
    expect(screen.getByRole("button", { name: "Save sound preset" })).toBeDisabled();
  });

  it("saves a new sound preset and refreshes the list", async () => {
    const user = userEvent.setup();
    render(<SoundPresetsPage />);
    await screen.findByText("Focus");
    const nameField = screen.getByLabelText("Sound preset name");
    await user.type(nameField, "Evening calm");
    await user.clear(screen.getByLabelText("Beat frequency"));
    await user.type(screen.getByLabelText("Beat frequency"), "6");
    await user.clear(screen.getByLabelText("Carrier frequency"));
    await user.type(screen.getByLabelText("Carrier frequency"), "528");
    fireEvent.change(screen.getByLabelText("Duration minutes"), { target: { value: "15" } });
    await user.selectOptions(screen.getByLabelText("Category"), "sleep");
    await user.click(screen.getByRole("button", { name: "Save sound preset" }));
    expect(apiMock.createPreset).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Evening calm",
        beat_frequency: 6,
        carrier_frequency: 528,
        duration_min: 15,
        category: "sleep",
      }),
    );
    await waitFor(() => expect(apiMock.listPresets).toHaveBeenCalledTimes(2));
    expect((nameField as HTMLInputElement).value).toBe("");
  });

  it("floors a cleared duration to one minute", async () => {
    const user = userEvent.setup();
    render(<SoundPresetsPage />);
    await screen.findByText("Focus");
    await user.type(screen.getByLabelText("Sound preset name"), "X");
    await user.clear(screen.getByLabelText("Duration minutes"));
    await user.click(screen.getByRole("button", { name: "Save sound preset" }));
    expect(apiMock.createPreset).toHaveBeenCalledWith(
      expect.objectContaining({ duration_min: 1 }),
    );
  });

  it("keeps a cleared duration editable so a retyped value is saved as typed", async () => {
    const user = userEvent.setup();
    render(<SoundPresetsPage />);
    await screen.findByText("Focus");
    await user.type(screen.getByLabelText("Sound preset name"), "Y");
    const duration = screen.getByLabelText("Duration minutes");
    await user.clear(duration);
    await user.type(duration, "45");
    await user.click(screen.getByRole("button", { name: "Save sound preset" }));
    expect(apiMock.createPreset).toHaveBeenCalledWith(
      expect.objectContaining({ duration_min: 45 }),
    );
  });

  it("previews a sound preset through the shared player", async () => {
    const user = userEvent.setup();
    render(<SoundPresetsPage />);
    await screen.findByText("Focus");
    await user.click(screen.getByRole("button", { name: "Preview Focus" }));
    expect(genMock.generateAudio).toHaveBeenCalledWith(
      "binaural",
      expect.objectContaining({ carrier_hz: 440, beat_hz: 14, duration_s: 30 }),
      expect.any(AbortSignal),
      expect.any(String),
      "1",
      expect.any(Function),
    );
    expect(await screen.findByTestId("player")).toHaveTextContent("blob:preview");
  });

  it("shows that an accepted preview is rendering on the server until its audio arrives", async () => {
    const user = userEvent.setup();
    let finish: (blob: Blob) => void = () => undefined;
    genMock.generateAudio.mockImplementation(
      (_endpoint, _body, _signal, _intent, _owner, onProgress: (update: unknown) => void) => {
        onProgress({ operation: "b".repeat(32), state: "running", queuedAhead: null });
        return new Promise<Blob>((resolve) => {
          finish = resolve;
        });
      },
    );
    render(<SoundPresetsPage />);
    await screen.findByText("Focus");
    await user.click(screen.getByRole("button", { name: "Preview Focus" }));
    expect(await screen.findByText(/^Rendering on the server…/)).toHaveAttribute("role", "status");
    finish(new Blob(["wav"]));
    expect(await screen.findByTestId("player")).toHaveTextContent("blob:preview");
    expect(screen.queryByText(/Rendering on the server/)).not.toBeInTheDocument();
  });

  it("revokes the previous preview and cleans up on unmount", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<SoundPresetsPage />);
    await screen.findByText("Focus");
    await user.click(screen.getByRole("button", { name: "Preview Focus" }));
    expect(await screen.findByTestId("player")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Preview Focus" }));
    expect(global.URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
    unmount();
    expect(global.URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it("deletes a sound preset and refreshes the list", async () => {
    const user = userEvent.setup();
    render(<SoundPresetsPage />);
    await screen.findByText("Focus");
    await user.click(screen.getByRole("button", { name: "Delete Focus" }));
    expect(apiMock.deletePreset).toHaveBeenCalledWith("p1");
    await waitFor(() => expect(apiMock.listPresets).toHaveBeenCalledTimes(2));
  });

  it("surfaces a listing error", async () => {
    apiMock.listPresets.mockRejectedValue(new Error("presets down"));
    render(<SoundPresetsPage />);
    expect(await screen.findByText("presets down")).toBeInTheDocument();
  });

  it("surfaces a save error", async () => {
    apiMock.createPreset.mockRejectedValue(new Error("save failed"));
    const user = userEvent.setup();
    render(<SoundPresetsPage />);
    await screen.findByText("Focus");
    await user.type(screen.getByLabelText("Sound preset name"), "X");
    await user.click(screen.getByRole("button", { name: "Save sound preset" }));
    expect(await screen.findByText("save failed")).toBeInTheDocument();
  });

  it("surfaces a preview error", async () => {
    genMock.generateAudio.mockRejectedValue(new Error("render down"));
    const user = userEvent.setup();
    render(<SoundPresetsPage />);
    await screen.findByText("Focus");
    await user.click(screen.getByRole("button", { name: "Preview Focus" }));
    expect(await screen.findByText("render down")).toBeInTheDocument();
  });

  it("surfaces a delete error", async () => {
    apiMock.deletePreset.mockRejectedValue(new Error("delete failed"));
    const user = userEvent.setup();
    render(<SoundPresetsPage />);
    await screen.findByText("Focus");
    await user.click(screen.getByRole("button", { name: "Delete Focus" }));
    expect(await screen.findByText("delete failed")).toBeInTheDocument();
  });

  it("falls back to generic messages for non-Error rejections", async () => {
    apiMock.createPreset.mockRejectedValue("nope");
    apiMock.deletePreset.mockRejectedValue("nope");
    genMock.generateAudio.mockRejectedValue("nope");
    const user = userEvent.setup();
    render(<SoundPresetsPage />);
    await screen.findByText("Focus");

    await user.type(screen.getByLabelText("Sound preset name"), "X");
    await user.click(screen.getByRole("button", { name: "Save sound preset" }));
    expect(await screen.findByText("Could not save sound preset")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Preview Focus" }));
    expect(await screen.findByText("Preview failed")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete Focus" }));
    expect(await screen.findByText("Could not delete sound preset")).toBeInTheDocument();
  });
});
