// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the SCPN physics-core screen
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1" } as { id: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  scpnInit: vi.fn(),
  scpnStep: vi.fn(),
  scpnState: vi.fn(),
  scpnAudio: vi.fn(),
  scpnSec: vi.fn(),
  scpnLayers: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
// The type guards are real; only the network methods are mocked.
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import ScpnPage from "./page";

const THETA = Array.from({ length: 16 }, (_, i) => i * 0.3);
const STATE = { theta: THETA, r_global: 0.42, step_count: 50 };
const AUDIO = {
  entrainment_intensity: 0.42,
  beat_hz: 10.5,
  brainwave_band: "alpha",
  spatial_angle_deg: 120,
  theurgic_mode: false,
};
const SEC = {
  v: 1.23,
  v_normalised: 0.5,
  r_global: 0.42,
  dv_dt: -0.01,
  coherence_score: 0.77,
};
const LAYERS = {
  layers: [
    { layer: 1, name: "Quantum Biological", omega_rad_s: 1.329, frequency_hz: 0.211, band: "delta" },
    { layer: 2, name: "Neurochemical", omega_rad_s: 251.327, frequency_hz: 40.0, band: "gamma" },
  ],
  count: 2,
};

function primeHappyPath() {
  apiMock.scpnInit.mockResolvedValue({ status: "initialized", has_rust: true, backend: "rust" });
  apiMock.scpnStep.mockResolvedValue({ snapshot: { ...STATE, t: 0.5 }, audio_mapping: AUDIO });
  apiMock.scpnState.mockResolvedValue(STATE);
  apiMock.scpnAudio.mockResolvedValue(AUDIO);
  apiMock.scpnSec.mockResolvedValue(SEC);
  apiMock.scpnLayers.mockResolvedValue(LAYERS);
}

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1" };
  authState.hydrated = true;
  Object.values(apiMock).forEach((f) => f.mockReset());
  primeHappyPath();
});
afterEach(() => cleanup());

describe("ScpnPage", () => {
  it("redirects to /login without a user", () => {
    authState.user = null;
    render(<ScpnPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("shows a loader until hydrated", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<ScpnPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("initialises the engine and renders coherence, mappings and layers", async () => {
    render(<ScpnPage />);
    await waitFor(() => expect(apiMock.scpnInit).toHaveBeenCalled());
    // Order parameter + phase wheel.
    expect(await screen.findByText("0.420")).toBeInTheDocument();
    expect(screen.getByLabelText("SCPN layer phases on the unit circle")).toBeInTheDocument();
    expect(screen.getByText("Rust UPDE engine")).toBeInTheDocument();
    // Audio mapping.
    expect(screen.getByText("10.50 Hz")).toBeInTheDocument();
    expect(screen.getByText("alpha")).toBeInTheDocument();
    expect(screen.getByText("42%")).toBeInTheDocument();
    // SEC.
    expect(screen.getByText("0.770")).toBeInTheDocument();
    // Layer catalogue.
    expect(screen.getByText("Neurochemical")).toBeInTheDocument();
    expect(screen.getByText("40.000 Hz")).toBeInTheDocument();
  });

  it("steps the solver on demand", async () => {
    const user = userEvent.setup();
    render(<ScpnPage />);
    await screen.findByText("0.420");
    apiMock.scpnState.mockResolvedValue({ ...STATE, r_global: 0.91, step_count: 100 });
    await user.click(screen.getByRole("button", { name: "Step solver" }));
    await waitFor(() => expect(apiMock.scpnStep).toHaveBeenCalledWith(50));
    expect(await screen.findByText("0.910")).toBeInTheDocument();
  });

  it("re-initialises with the current parameters", async () => {
    const user = userEvent.setup();
    render(<ScpnPage />);
    await screen.findByText("0.420");
    apiMock.scpnInit.mockClear();
    await user.click(screen.getByRole("button", { name: "Re-initialise" }));
    await waitFor(() => expect(apiMock.scpnInit).toHaveBeenCalled());
  });

  it("steps with the chosen number of steps", async () => {
    const user = userEvent.setup();
    render(<ScpnPage />);
    await screen.findByText("0.420");
    fireEvent.change(screen.getByLabelText("Steps to advance"), { target: { value: "200" } });
    await user.click(screen.getByRole("button", { name: "Step solver" }));
    await waitFor(() => expect(apiMock.scpnStep).toHaveBeenCalledWith(200));
  });

  it("re-initialises with an adjusted field pressure", async () => {
    render(<ScpnPage />);
    await screen.findByText("0.420");
    fireEvent.change(screen.getByLabelText("Field pressure"), { target: { value: "1.5" } });
    apiMock.scpnInit.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Re-initialise" }));
    await waitFor(() => expect(apiMock.scpnInit).toHaveBeenCalledWith(0.01, 1.5, 0.05));
  });

  it("treats a failed audio request as unavailable", async () => {
    apiMock.scpnAudio.mockRejectedValue(new Error("audio endpoint down"));
    render(<ScpnPage />);
    expect(
      await screen.findByText("Audio mapping is not available on this backend."),
    ).toBeInTheDocument();
  });

  it("marks the audio mapping unavailable when the backend returns an error", async () => {
    apiMock.scpnAudio.mockResolvedValue({ error: "audio_mapping not available for stochastic bridge" });
    render(<ScpnPage />);
    expect(
      await screen.findByText("Audio mapping is not available on this backend."),
    ).toBeInTheDocument();
  });

  it("marks SEC unavailable when the engine cannot provide it", async () => {
    apiMock.scpnSec.mockRejectedValue(new Error("SEC not available for Python SCPN live engine"));
    render(<ScpnPage />);
    expect(
      await screen.findByText("The SEC functional is only available on the Rust engine."),
    ).toBeInTheDocument();
  });

  it("shows the real backend label on the Python fallback", async () => {
    apiMock.scpnInit.mockResolvedValue({
      status: "initialized",
      has_rust: false,
      backend: "python-scpn-codebase",
    });
    render(<ScpnPage />);
    expect(await screen.findByText("python-scpn-codebase")).toBeInTheDocument();
    expect(screen.queryByText("Rust UPDE engine")).not.toBeInTheDocument();
  });

  it("flags theurgic mode when the engine is fully locked", async () => {
    apiMock.scpnAudio.mockResolvedValue({ ...AUDIO, theurgic_mode: true });
    render(<ScpnPage />);
    expect(await screen.findByText("Theurgic mode — fully locked")).toBeInTheDocument();
  });

  it("surfaces an init error", async () => {
    apiMock.scpnInit.mockRejectedValueOnce(new Error("engine down"));
    render(<ScpnPage />);
    expect(await screen.findByText("engine down")).toBeInTheDocument();
  });

  it("surfaces a step error", async () => {
    const user = userEvent.setup();
    render(<ScpnPage />);
    await screen.findByText("0.420");
    apiMock.scpnStep.mockRejectedValueOnce(new Error("step failed"));
    await user.click(screen.getByRole("button", { name: "Step solver" }));
    expect(await screen.findByText("step failed")).toBeInTheDocument();
  });
});
