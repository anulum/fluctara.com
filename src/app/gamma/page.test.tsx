// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the gamma (GENUS) screen
import { act, cleanup, render, screen } from "@testing-library/react";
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
    expect(screen.getByText("Photosensitive Seizures").closest('[lang="en"][translate="no"]')).toBeInTheDocument();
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

  it("omits contraindications and research sections when empty", async () => {
    apiMock.genusProtocol.mockResolvedValueOnce({
      ...PROTOCOL,
      contraindications: [],
      research_refs: [],
    });
    render(<GammaPage />);
    expect(await screen.findByText("40 Hz")).toBeInTheDocument();
    expect(screen.queryByText("Do not use if you have")).not.toBeInTheDocument();
    expect(screen.queryByText("Research")).not.toBeInTheDocument();
  });

  it("clears errors and discards stale protocol responses and rejections across account switches", async () => {
    let resolveProtoA!: (value: GenusProtocol) => void;
    let rejectProtoB!: (reason?: unknown) => void;

    // 1. User A encounters an error; switching to User B must clear the error and load fresh data.
    apiMock.genusProtocol.mockRejectedValueOnce(new Error("user A outage"));
    const { rerender } = render(<GammaPage />);
    expect(await screen.findByText("user A outage")).toBeInTheDocument();

    authState.user = { id: "2", email: "b@b.c", display_name: "User B" };
    apiMock.genusProtocol.mockImplementationOnce(
      () =>
        new Promise<GenusProtocol>((resolve) => {
          resolveProtoA = resolve;
        }),
    );
    apiMock.genusTests.mockResolvedValueOnce({ tests: ["stale_test"] });
    rerender(<GammaPage />);
    expect(screen.queryByText("user A outage")).not.toBeInTheDocument();

    // 2. Switch to User C before User B settles; late resolution from User B must be discarded.
    authState.user = { id: "3", email: "c@b.c", display_name: "User C" };
    apiMock.genusProtocol.mockResolvedValueOnce({ ...PROTOCOL, name: "Fresh User C Protocol" });
    apiMock.genusTests.mockResolvedValueOnce({ tests: ["digit_span_forward"] });
    rerender(<GammaPage />);
    expect(await screen.findByText("Fresh User C Protocol")).toBeInTheDocument();

    await act(async () => {
      resolveProtoA({ ...PROTOCOL, name: "Stale User B Protocol" });
      await Promise.resolve();
    });
    expect(screen.queryByText("Stale User B Protocol")).not.toBeInTheDocument();
    expect(screen.getByText("Fresh User C Protocol")).toBeInTheDocument();

    // 3. Switch to User D whose fetch rejects after switching to User E; late rejection discarded.
    authState.user = { id: "4", email: "d@b.c", display_name: "User D" };
    apiMock.genusProtocol.mockImplementationOnce(
      () =>
        new Promise<GenusProtocol>((_, reject) => {
          rejectProtoB = reject;
        }),
    );
    apiMock.genusTests.mockResolvedValueOnce({ tests: [] });
    rerender(<GammaPage />);

    authState.user = { id: "5", email: "e@b.c", display_name: "User E" };
    apiMock.genusProtocol.mockResolvedValueOnce(PROTOCOL);
    apiMock.genusTests.mockResolvedValueOnce({ tests: ["face_name"] });
    rerender(<GammaPage />);
    expect(await screen.findByText("40 Hz")).toBeInTheDocument();

    await act(async () => {
      rejectProtoB(new Error("stale gamma failure"));
      await Promise.resolve();
    });
    expect(screen.queryByText("stale gamma failure")).not.toBeInTheDocument();
    expect(screen.getByText("40 Hz")).toBeInTheDocument();
  });
});
