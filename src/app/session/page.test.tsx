// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the session screen (protocol picker + player)
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const apiMock = vi.hoisted(() => ({ protocols: vi.fn(), generateBinaural: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as { id: string; email: string; display_name: string } | null,
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: authState.user, logout: vi.fn() }) }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import SessionPage from "./page";

const FOCUS = { id: "deep_focus", name: "Deep Focus & Flow", category: "focus", phases: 4, duration_s: 1530 };

class FakeAudio {
  loop = false;
  play = vi.fn().mockResolvedValue(undefined);
  pause = vi.fn();
  constructor(public src: string) {}
}

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  apiMock.protocols.mockResolvedValue({ protocols: [FOCUS] });
  apiMock.generateBinaural.mockResolvedValue(new Blob(["wav"]));
  global.URL.createObjectURL = vi.fn(() => "blob:x");
  global.URL.revokeObjectURL = vi.fn();
  vi.stubGlobal("Audio", FakeAudio);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SessionPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<SessionPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("loads protocols and generates + plays audio on selection", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    expect(await screen.findByText("Deep Focus & Flow")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Deep Focus & Flow/ }));
    expect(apiMock.generateBinaural).toHaveBeenCalledWith(200, 18, 30);
    expect(await screen.findByText(/Playing preview/)).toBeInTheDocument();
  });

  it("shows an error when protocols fail to load", async () => {
    apiMock.protocols.mockRejectedValue(new Error("protocols down"));
    render(<SessionPage />);
    expect(await screen.findByText("protocols down")).toBeInTheDocument();
  });

  it("shows an error when audio generation fails", async () => {
    apiMock.generateBinaural.mockRejectedValue(new Error("Audio generation failed (500)"));
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByText(/Audio generation failed/)).toBeInTheDocument();
  });

  it("falls back to default alpha parameters for an unknown category", async () => {
    apiMock.protocols.mockResolvedValue({
      protocols: [{ id: "x", name: "Custom X", category: "unknown", phases: 2, duration_s: 600 }],
    });
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Custom X/ }));
    expect(apiMock.generateBinaural).toHaveBeenCalledWith(200, 10, 30);
  });

  it("stops playback from the player control", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByText(/Playing preview/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByText("Ready")).toBeInTheDocument();
  });
});
