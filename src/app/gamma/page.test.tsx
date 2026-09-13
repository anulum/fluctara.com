// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the gamma (GENUS) screen
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GenusProtocol } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({ genusProtocol: vi.fn(), genusTests: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import GammaPage from "./page";

const PROTOCOL: GenusProtocol = {
  id: "genus_40hz",
  name: "GENUS — Gamma Entrainment Using Sensory Stimulation",
  frequency_hz: 40,
  duration_min: 60,
  modality: "audio_visual",
  description: "40 Hz gamma stimulation based on MIT Picower research.",
  contraindications: ["epilepsy", "photosensitive_seizures", "pacemaker"],
  research_refs: ["Iaccarino et al. (2016) Nature 540:230-235"],
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.genusProtocol.mockReset().mockResolvedValue(PROTOCOL);
  apiMock.genusTests.mockReset().mockResolvedValue({ tests: ["face_name", "digit_span_forward"] });
});
afterEach(() => cleanup());

describe("GammaPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<GammaPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<GammaPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("renders the protocol, contraindications, battery and research", async () => {
    render(<GammaPage />);
    expect(await screen.findByText("40 Hz")).toBeInTheDocument();
    expect(screen.getByText("60 min · audio + visual")).toBeInTheDocument();
    expect(screen.getByText(/MIT Picower research/)).toBeInTheDocument();
    expect(screen.getByText("Photosensitive Seizures")).toBeInTheDocument();
    expect(screen.getByText("Face Name")).toBeInTheDocument();
    expect(screen.getByText("Digit Span Forward")).toBeInTheDocument();
    expect(screen.getByText(/Iaccarino et al\. \(2016\)/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Render 40 Hz gamma audio" })).toHaveAttribute("href", "/protocol-audio#gamma");
  });

  it("surfaces a load failure", async () => {
    apiMock.genusProtocol.mockRejectedValueOnce(new Error("protocol down"));
    render(<GammaPage />);
    expect(await screen.findByText("protocol down")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error failure", async () => {
    apiMock.genusProtocol.mockRejectedValueOnce("x");
    render(<GammaPage />);
    expect(await screen.findByText("Could not load the protocol")).toBeInTheDocument();
  });
});
