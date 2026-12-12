// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the SCPN physics-core screen (classic UPDE and compiled Kuramoto v1)
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1" } as { id: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  privacyConsents: vi.fn(),
  scpnInit: vi.fn(),
  scpnCompile: vi.fn(),
  scpnStep: vi.fn(),
  scpnState: vi.fn(),
  scpnAudio: vi.fn(),
  scpnSec: vi.fn(),
  scpnTopology: vi.fn(),
  scpnLayers: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import { announceWithdrawal, onWithdrawal } from "@/lib/privacy-choice";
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
const TOPOLOGY = {
  h0_bars: [{ birth: 0, death: 0.26, lifetime: 0.26 }],
  h1_bars: [{ birth: 0.26, death: 1.73, lifetime: 1.47 }],
  h0_count: 15,
  h1_count: 1,
  h1_max_lifetime: 1.47,
  normalised_entropy_total: 0.91,
  loop_dominance: 0.2,
  phi_e: 0.182,
  point_count: 16,
  original_point_count: 16,
  budget_ms: 5.0,
  elapsed_ms: 0.28,
  within_budget: true,
  truncated_by_budget: false,
  cloud_source: "instantaneous_phases",
  evidence_tier: "mathematics",
  research_status: "contested_research",
};
const LAYERS = {
  layers: [
    { layer: 1, name: "Quantum Biological", omega_rad_s: 1.329, frequency_hz: 0.211, band: "delta" },
    { layer: 2, name: "Neurochemical", omega_rad_s: 251.327, frequency_hz: 40.0, band: "gamma" },
    { layer: 3, name: "Autonomic Band", omega_rad_s: 0.628, frequency_hz: 0.1, band: "infraslow" },
  ],
  count: 3,
};

const COMPILED_SHA = "8c503782f8d0a5d448d7d8ceeef4a70b87cd77dc11a97e8178e1f73f13b89a0f";
const PASSPORT_SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0";
const COMPILED_RESPONSE = {
  status: "compiled" as const,
  has_rust: true,
  backend: "rust-compiled-kuramoto-v1",
  model_name: "fluctara.compiled-kuramoto-sakaguchi-prc",
  model_version: "1.0.0",
  program_sha256: COMPILED_SHA,
  seed_decimal: "42",
  calibrated: false,
  passport_sha256: null,
  iaf_source_record_id: null,
  breath_resonance_source_record_id: null,
  illustrative: true,
  frequency_recipe: "klimesch-1999-genus-smr-hrv.v1",
  objective: "phase_synchronisation" as const,
  node_names: Array.from({ length: 16 }, (_, idx) => `node_${idx}`),
  edge_count: 142,
  snapshot: {
    theta: THETA,
    t: 0.0,
    r_global: 0.64,
    step_count: 0,
    r_target: 0.71,
    r_cluster: 0.58,
    metastability: 0.0042,
    mean_coupling_k: 1.235,
  },
  audio_mapping: {
    ...AUDIO,
    brainwave_band: "custom_band",
  },
};

function primeHappyPath() {
  apiMock.privacyConsents.mockResolvedValue([
    { purpose_id: "PUR-BIOMETRIC", granted: true, state: "granted" },
  ]);
  apiMock.scpnInit.mockResolvedValue({ status: "initialized", has_rust: true, backend: "rust" });
  apiMock.scpnCompile.mockResolvedValue(COMPILED_RESPONSE);
  apiMock.scpnStep.mockResolvedValue({ snapshot: { ...STATE, t: 0.5 }, audio_mapping: AUDIO });
  apiMock.scpnState.mockResolvedValue(STATE);
  apiMock.scpnAudio.mockResolvedValue(AUDIO);
  apiMock.scpnSec.mockResolvedValue(SEC);
  apiMock.scpnTopology.mockResolvedValue(TOPOLOGY);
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

  it("initialises the UPDE engine and renders coherence, mappings and layers", async () => {
    render(<ScpnPage />);
    await waitFor(() => expect(apiMock.scpnInit).toHaveBeenCalled());
    expect(await screen.findByText("0.420")).toBeInTheDocument();
    expect(screen.getByLabelText("SCPN layer phases on the unit circle")).toBeInTheDocument();
    expect(screen.getByText("Rust UPDE engine")).toBeInTheDocument();
    expect(screen.getByText("10.50 Hz")).toBeInTheDocument();
    expect(screen.getByText("alpha")).toBeInTheDocument();
    expect(screen.getByText("42%")).toBeInTheDocument();
    expect(screen.getByText("0.770")).toBeInTheDocument();
    expect(screen.getByText("Neurochemical")).toBeInTheDocument();
    expect(screen.getByText("40.000 Hz")).toBeInTheDocument();
    expect(screen.getByText("infraslow")).toBeInTheDocument();
  });

  it("steps the solver on demand and handles empty phase lists gracefully", async () => {
    const user = userEvent.setup();
    render(<ScpnPage />);
    await screen.findByText("0.420");
    apiMock.scpnState.mockResolvedValue({ theta: [], r_global: 0.91, step_count: 100 });
    await user.click(screen.getByRole("button", { name: "Step solver" }));
    await waitFor(() => expect(apiMock.scpnStep).toHaveBeenCalledWith(50));
    expect(await screen.findByText("0.910")).toBeInTheDocument();
  });

  it("re-initialises UPDE with adjusted sliders and custom step counts", async () => {
    render(<ScpnPage />);
    await screen.findByText("0.420");
    fireEvent.change(screen.getByLabelText("Field pressure"), { target: { value: "1.5" } });
    fireEvent.change(screen.getByLabelText("Noise"), { target: { value: "0.12" } });
    fireEvent.change(screen.getByLabelText("Timestep dt"), { target: { value: "0.02" } });
    fireEvent.change(screen.getByLabelText("Steps to advance"), { target: { value: "0" } });
    apiMock.scpnInit.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Re-initialise" }));
    await waitFor(() => expect(apiMock.scpnInit).toHaveBeenCalledWith(0.02, 1.5, 0.12));

    fireEvent.click(screen.getByRole("button", { name: "Step solver" }));
    await waitFor(() => expect(apiMock.scpnStep).toHaveBeenCalledWith(1));
  });

  it("switches to Compiled Kuramoto-Sakaguchi-PRC, exposes provenance and calibration, and switches back", async () => {
    const user = userEvent.setup();
    render(<ScpnPage />);
    await screen.findByText("0.420");

    await user.click(screen.getByRole("button", { name: "Compiled Kuramoto-Sakaguchi-PRC" }));
    await waitFor(() =>
      expect(apiMock.scpnCompile).toHaveBeenCalledWith({
        objective: "phase_synchronisation",
        dt_s: 0.001,
        seed_decimal: "42",
        structural_gain: 1.2,
        noise_sigma: 0.05,
        iaf_hz: null,
        respiratory_resonance_hz: null,
      }),
    );
    expect(await screen.findByText("Rust CompiledKuramotoV1")).toBeInTheDocument();
    expect(screen.getByText("User-entered / default anchors")).toBeInTheDocument();
    expect(screen.getByText("seed:42")).toBeInTheDocument();
    expect(screen.getByText("Illustrative connectome prior")).toBeInTheDocument();
    expect(screen.getByText(/sha256:8c503782f8d0/)).toBeInTheDocument();
    expect(screen.getByText("0.710")).toBeInTheDocument();
    expect(screen.getByText("0.580")).toBeInTheDocument();
    expect(screen.getByText("0.0042")).toBeInTheDocument();
    expect(screen.getByText("1.235 rad/s")).toBeInTheDocument();
    expect(screen.getByText("Compiled network nodes")).toBeInTheDocument();
    expect(screen.queryByLabelText("Measured personal calibration")).not.toBeInTheDocument();

    // Configure cluster_desynchronisation with user-entered anchors and large uint64 seed (> 2^53),
    // and verify server-verified calibration badge when the backend returns passport_sha256.
    fireEvent.change(screen.getByLabelText("Compiled objective"), {
      target: { value: "cluster_desynchronisation" },
    });
    fireEvent.change(screen.getByLabelText("Seed (uint64)"), {
      target: { value: "9007199254740993" },
    });
    fireEvent.change(screen.getByLabelText("User-entered IAF anchor (Hz)"), {
      target: { value: "10.4" },
    });
    fireEvent.change(screen.getByLabelText("User-entered breathing anchor (Hz)"), {
      target: { value: "not-a-number" },
    });
    fireEvent.change(screen.getByLabelText("Structural gain"), { target: { value: "2.0" } });
    fireEvent.change(screen.getByLabelText("Noise"), { target: { value: "0.25" } });
    fireEvent.change(screen.getByLabelText("Compiled dt"), { target: { value: "0.002" } });

    apiMock.scpnCompile.mockResolvedValueOnce({
      ...COMPILED_RESPONSE,
      has_rust: false,
      backend: "python-reference-compiled-kuramoto-v1",
      seed_decimal: "9007199254740993",
      calibrated: true,
      passport_sha256: PASSPORT_SHA,
      iaf_source_record_id: "iaf-eeg-1",
      breath_resonance_source_record_id: "hrv-sweep-1",
      illustrative: false,
      objective: "cluster_desynchronisation",
      snapshot: {
        theta: THETA,
        t: 0.0,
        r_global: 0.55,
        step_count: 0,
      },
    });
    await user.click(screen.getByRole("button", { name: "Compile program" }));
    await waitFor(() =>
      expect(apiMock.scpnCompile).toHaveBeenLastCalledWith({
        objective: "cluster_desynchronisation",
        dt_s: 0.002,
        seed_decimal: "9007199254740993",
        structural_gain: 2.0,
        noise_sigma: 0.25,
        iaf_hz: 10.4,
        respiratory_resonance_hz: null,
      }),
    );
    expect(await screen.findByText("python-reference-compiled-kuramoto-v1")).toBeInTheDocument();
    expect(screen.getByText("Server-verified calibration")).toBeInTheDocument();
    expect(screen.getByText("seed:9007199254740993")).toBeInTheDocument();
    expect(screen.getByText("Empirical structural prior")).toBeInTheDocument();
    expect(screen.getByText("0.000 rad/s")).toBeInTheDocument();

    // Omitting Seed (uint64) sends no seed_decimal field so server default applies.
    fireEvent.change(screen.getByLabelText("Seed (uint64)"), { target: { value: "   " } });
    await user.click(screen.getByRole("button", { name: "Compile program" }));
    await waitFor(() =>
      expect(apiMock.scpnCompile).toHaveBeenLastCalledWith({
        objective: "cluster_desynchronisation",
        dt_s: 0.002,
        structural_gain: 2.0,
        noise_sigma: 0.25,
        iaf_hz: 10.4,
        respiratory_resonance_hz: null,
      }),
    );

    // Switch back to classic UPDE mode.
    apiMock.scpnInit.mockClear();
    await user.click(screen.getByRole("button", { name: "Classic 16-layer UPDE" }));
    await waitFor(() => expect(apiMock.scpnInit).toHaveBeenCalled());
  });

  it("keeps typed anchors local until granted and handles a later refusal", async () => {
    const user = userEvent.setup();
    render(<ScpnPage />);
    await screen.findByText("0.420");
    await user.click(screen.getByRole("button", { name: "Compiled Kuramoto-Sakaguchi-PRC" }));
    const field = await screen.findByLabelText("User-entered breathing anchor (Hz)");
    const compile = screen.getByRole("button", { name: "Compile program" });
    expect(apiMock.privacyConsents).not.toHaveBeenCalled();
    await user.type(field, "0.12");
    apiMock.privacyConsents.mockResolvedValueOnce([
      { purpose_id: "PUR-PERSONALISE", granted: true, state: "granted" },
      { purpose_id: "PUR-BIOMETRIC", granted: true, state: "expired" },
    ]);
    await user.click(compile);
    expect(await screen.findByRole("alert")).toHaveTextContent("clear both fields");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    expect(apiMock.scpnCompile).toHaveBeenCalledTimes(1);
    apiMock.scpnCompile.mockRejectedValueOnce(
      new Error(JSON.stringify({ code: "privacy_choice_required", purpose: "PUR-BIOMETRIC" })),
    );
    await user.click(compile);
    expect(apiMock.scpnCompile).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("alert")).toHaveTextContent("allow biometric processing");
    await user.clear(field);
    await user.click(compile);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(apiMock.scpnCompile).toHaveBeenLastCalledWith(
      expect.objectContaining({ iaf_hz: null, respiratory_resonance_hz: null }),
    );
  });

  it("keeps a running UPDE simulation when biometric consent is withdrawn", async () => {
    render(<ScpnPage />);
    await screen.findByText("Rust UPDE engine");
    const received = vi.fn();
    const stop = onWithdrawal("PUR-BIOMETRIC", received);
    try {
      announceWithdrawal("PUR-BIOMETRIC");
      await waitFor(() => expect(received).toHaveBeenCalledOnce());
      expect(apiMock.scpnInit).toHaveBeenCalledOnce();
      expect(screen.getByText("0.420")).toBeInTheDocument();
    } finally {
      stop();
    }
  });

  it("forgets a compiled view and blocks a pending submission when another tab withdraws", async () => {
    const user = userEvent.setup();
    render(<ScpnPage />);
    await screen.findByText("0.420");
    const switchMode = () => user.click(screen.getByRole("button", { name: "Compiled Kuramoto-Sakaguchi-PRC" }));
    await switchMode();
    await user.type(await screen.findByLabelText("User-entered IAF anchor (Hz)"), "9.5");
    let grant!: () => void;
    apiMock.privacyConsents.mockImplementationOnce(() => new Promise((resolve) => {
      grant = () => resolve([{ purpose_id: "PUR-BIOMETRIC", granted: true, state: "granted" }]);
    }));
    await user.click(screen.getByRole("button", { name: "Compile program" }));
    announceWithdrawal("PUR-BIOMETRIC");
    expect(await screen.findByText("Rust UPDE engine")).toBeInTheDocument();
    await act(async () => grant());
    expect(apiMock.scpnCompile).toHaveBeenCalledTimes(1);
    await switchMode();
    expect(await screen.findByLabelText("User-entered IAF anchor (Hz)")).toHaveValue("");
  });

  it("surfaces compile errors cleanly", async () => {
    const user = userEvent.setup();
    render(<ScpnPage />);
    await screen.findByText("0.420");
    apiMock.scpnCompile.mockRejectedValueOnce(new Error("compile refused"));
    await user.click(screen.getByRole("button", { name: "Compiled Kuramoto-Sakaguchi-PRC" }));
    expect(await screen.findByText("compile refused")).toBeInTheDocument();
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
    apiMock.scpnSec.mockRejectedValueOnce(new Error("SEC not available for Python SCPN live engine"));
    render(<ScpnPage />);
    expect(
      await screen.findByText("The SEC functional is only available on the Rust engine."),
    ).toBeInTheDocument();
  });

  it("marks SEC unavailable when the backend returns an error payload", async () => {
    apiMock.scpnSec.mockResolvedValueOnce({ error: "SEC not available for stochastic bridge" });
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

  it("isolates compiled calibration state across account switches and discards late settlements", async () => {
    const user = userEvent.setup();
    authState.user = { id: "alice" };
    apiMock.scpnCompile.mockResolvedValueOnce({
      ...COMPILED_RESPONSE,
      calibrated: true,
      passport_sha256: PASSPORT_SHA,
    });
    const { rerender } = render(<ScpnPage />);
    await screen.findByText("0.420");
    await user.click(screen.getByRole("button", { name: "Compiled Kuramoto-Sakaguchi-PRC" }));
    expect(await screen.findByText("Server-verified calibration")).toBeInTheDocument();

    // Start a deferred compile for Alice, then switch account to Bob before it settles.
    let resolveAliceCompile!: (
      v: Omit<typeof COMPILED_RESPONSE, "passport_sha256"> & { passport_sha256: string | null },
    ) => void;
    apiMock.scpnCompile.mockReturnValueOnce(
      new Promise((res) => {
        resolveAliceCompile = res;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Compile program" }));
    await waitFor(() => expect(apiMock.scpnCompile).toHaveBeenCalledTimes(2));

    let resolveBobInit!: (v: { status: string; has_rust: boolean; backend: string }) => void;
    apiMock.scpnInit.mockReturnValueOnce(
      new Promise((res) => {
        resolveBobInit = res;
      }),
    );

    authState.user = { id: "bob" };
    rerender(<ScpnPage />);
    // Alice's compiled badge and calibrated provenance are gone immediately on frame 0.
    expect(screen.queryByText("Server-verified calibration")).not.toBeInTheDocument();
    expect(screen.getByText("Starting the engine…")).toBeInTheDocument();

    // Alice's late compile resolves — must NOT appear on Bob's screen.
    await act(async () => {
      resolveAliceCompile({
        ...COMPILED_RESPONSE,
        calibrated: true,
        passport_sha256: PASSPORT_SHA,
      });
      await Promise.resolve();
    });
    expect(screen.queryByText("Server-verified calibration")).not.toBeInTheDocument();

    // Bob's init finishes cleanly in UPDE mode.
    await act(async () => {
      resolveBobInit({ status: "initialized", has_rust: true, backend: "rust" });
      await Promise.resolve();
    });
    expect(await screen.findByText("Rust UPDE engine")).toBeInTheDocument();
    expect(screen.queryByText("Server-verified calibration")).not.toBeInTheDocument();
  });

  it("disables mode switching while initial UPDE load is pending and re-enables after settlement or failure", async () => {
    // 1. Initial UPDE load pending: mode buttons stay disabled so Compiled cannot race ahead on the server.
    let resolveInit!: (v: { status: string; has_rust: boolean; backend: string }) => void;
    apiMock.scpnInit.mockReturnValueOnce(
      new Promise((res) => {
        resolveInit = res;
      }),
    );
    const first = render(<ScpnPage />);
    await waitFor(() => expect(apiMock.scpnInit).toHaveBeenCalledTimes(1));

    const updeBtn = screen.getByRole("button", { name: "Classic 16-layer UPDE" });
    const compiledBtn = screen.getByRole("button", { name: "Compiled Kuramoto-Sakaguchi-PRC" });
    expect(updeBtn).toBeDisabled();
    expect(compiledBtn).toBeDisabled();

    fireEvent.click(compiledBtn);
    expect(apiMock.scpnCompile).not.toHaveBeenCalled();

    // Once initial UPDE finishes, mode buttons re-enable and switching to Compiled works cleanly.
    await act(async () => {
      resolveInit({ status: "initialized", has_rust: true, backend: "rust" });
      await Promise.resolve();
    });
    expect(await screen.findByText("Rust UPDE engine")).toBeInTheDocument();
    expect(updeBtn).not.toBeDisabled();
    expect(compiledBtn).not.toBeDisabled();

    fireEvent.click(compiledBtn);
    expect(await screen.findByText("Rust CompiledKuramotoV1")).toBeInTheDocument();
    first.unmount();

    // 2. Initial UPDE failure also clears busy so the user can retry or switch modes.
    let rejectInit!: (err: unknown) => void;
    apiMock.scpnInit.mockReturnValueOnce(
      new Promise((_res, rej) => {
        rejectInit = rej;
      }),
    );
    const second = render(<ScpnPage />);
    await waitFor(() => expect(apiMock.scpnInit).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button", { name: "Classic 16-layer UPDE" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Compiled Kuramoto-Sakaguchi-PRC" }),
    ).toBeDisabled();

    await act(async () => {
      rejectInit(new Error("initial upde failure"));
      await Promise.resolve();
    });
    expect(await screen.findByText("initial upde failure")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Classic 16-layer UPDE" })).not.toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Compiled Kuramoto-Sakaguchi-PRC" }),
    ).not.toBeDisabled();
    second.unmount();

    // 3. Stale initial UPDE resolution and rejection after account switch are discarded cleanly.
    let resolveStaleInit!: (v: { status: string; has_rust: boolean; backend: string }) => void;
    apiMock.scpnInit.mockReturnValueOnce(
      new Promise((res) => {
        resolveStaleInit = res;
      }),
    );
    authState.user = { id: "user-a" };
    const { rerender, unmount } = render(<ScpnPage />);
    await waitFor(() => expect(apiMock.scpnInit).toHaveBeenCalledTimes(3));

    authState.user = { id: "user-b" };
    rerender(<ScpnPage />);
    expect(await screen.findByText("Rust UPDE engine")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Compiled Kuramoto-Sakaguchi-PRC" }));
    expect(await screen.findByText("Rust CompiledKuramotoV1")).toBeInTheDocument();

    await act(async () => {
      resolveStaleInit({ status: "initialized", has_rust: true, backend: "rust" });
      await Promise.resolve();
    });
    expect(screen.getByText("Rust CompiledKuramotoV1")).toBeInTheDocument();
    expect(screen.queryByText("Rust UPDE engine")).not.toBeInTheDocument();

    let rejectStaleInit!: (err: unknown) => void;
    apiMock.scpnInit.mockReturnValueOnce(
      new Promise((_res, rej) => {
        rejectStaleInit = rej;
      }),
    );
    authState.user = { id: "user-c" };
    rerender(<ScpnPage />);
    await waitFor(() => expect(apiMock.scpnInit).toHaveBeenCalledTimes(5));

    authState.user = { id: "user-d" };
    rerender(<ScpnPage />);
    expect(await screen.findByText("Rust UPDE engine")).toBeInTheDocument();

    await act(async () => {
      rejectStaleInit(new Error("stale upde failure"));
      await Promise.resolve();
    });
    expect(screen.queryByText("stale upde failure")).not.toBeInTheDocument();
    unmount();
  });

  it("discards in-flight compile/step settlements on unmount and falls back on non-Error throws", async () => {
    // Non-Error throw falls back to a human-readable message rather than "undefined".
    apiMock.scpnInit.mockRejectedValueOnce("opaque-failure");
    const first = render(<ScpnPage />);
    expect(await screen.findByText("Could not initialise the SCPN engine")).toBeInTheDocument();
    first.unmount();

    // In-flight compile rejection after unmount is ignored.
    let rejectCompile!: (err: unknown) => void;
    apiMock.scpnCompile.mockReturnValueOnce(
      new Promise((_res, rej) => {
        rejectCompile = rej;
      }),
    );
    const second = render(<ScpnPage />);
    await screen.findByText("0.420");
    fireEvent.click(screen.getByRole("button", { name: "Compiled Kuramoto-Sakaguchi-PRC" }));
    await waitFor(() => expect(apiMock.scpnCompile).toHaveBeenCalledTimes(1));
    second.unmount();
    await act(async () => {
      rejectCompile(new Error("late compile fail"));
      await Promise.resolve();
    });

    // In-flight step resolution and rejection after unmount are ignored.
    let resolveStep!: (v: unknown) => void;
    apiMock.scpnStep.mockReturnValueOnce(
      new Promise((res) => {
        resolveStep = res;
      }),
    );
    const third = render(<ScpnPage />);
    await screen.findByText("0.420");
    fireEvent.click(screen.getByRole("button", { name: "Step solver" }));
    await waitFor(() => expect(apiMock.scpnStep).toHaveBeenCalledTimes(1));
    third.unmount();
    await act(async () => {
      resolveStep({ snapshot: { ...STATE, t: 0.5 }, audio_mapping: AUDIO });
      await Promise.resolve();
    });

    let rejectStep!: (err: unknown) => void;
    apiMock.scpnStep.mockReturnValueOnce(
      new Promise((_res, rej) => {
        rejectStep = rej;
      }),
    );
    const fourth = render(<ScpnPage />);
    await screen.findByText("0.420");
    fireEvent.click(screen.getByRole("button", { name: "Step solver" }));
    await waitFor(() => expect(apiMock.scpnStep).toHaveBeenCalledTimes(2));
    fourth.unmount();
    await act(async () => {
      rejectStep("late step fail");
      await Promise.resolve();
    });

    // In-flight busy UPDE re-initialisation settling after unmount skips setBusy(false).
    const fifth = render(<ScpnPage />);
    await screen.findByText("0.420");
    apiMock.scpnInit.mockClear();
    let resolveReinit!: (v: { status: string; has_rust: boolean; backend: string }) => void;
    apiMock.scpnInit.mockReturnValueOnce(
      new Promise((res) => {
        resolveReinit = res;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Re-initialise" }));
    await waitFor(() => expect(apiMock.scpnInit).toHaveBeenCalledTimes(1));
    fifth.unmount();
    await act(async () => {
      resolveReinit({ status: "initialized", has_rust: true, backend: "rust" });
      await Promise.resolve();
    });
  });

  it("renders Vietoris-Rips H0/H1 barcode and Phi_E telemetry with mathematics/contested_research badges", async () => {
    const first = render(<ScpnPage />);
    expect(await screen.findByText("Vietoris-Rips topology (H0 / H1 & Φ_E)")).toBeInTheDocument();
    expect(screen.getByText("mathematics")).toBeInTheDocument();
    expect(screen.getByText("contested_research")).toBeInTheDocument();
    expect(screen.getByText("0.182")).toBeInTheDocument();
    expect(screen.getByText("1.470")).toBeInTheDocument();
    expect(screen.getByText("15 / 1")).toBeInTheDocument();
    expect(screen.getByText("Within 5.0 ms")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Vietoris-Rips H0 and H1 persistence barcode" }),
    ).toBeInTheDocument();
    first.unmount();

    // Budget-capped partial summary withholds H1 metrics cleanly instead of showing 0/-0.0.
    apiMock.scpnTopology.mockResolvedValueOnce({
      ...TOPOLOGY,
      h1_bars: [],
      h1_count: null,
      h1_max_lifetime: null,
      phi_e: null,
      budget_ms: 2.5,
      elapsed_ms: 2.6,
      within_budget: false,
      truncated_by_budget: true,
    });
    const partial = render(<ScpnPage />);
    expect(await screen.findByText("Partial — H1 withheld")).toBeInTheDocument();
    expect(screen.getByText("Capped (2.5 ms)")).toBeInTheDocument();
    expect(screen.getAllByText("Withheld")).toHaveLength(2);
    expect(screen.getByText("15 / —")).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Vietoris-Rips H0 persistence barcode (H1 withheld due to budget cap)",
      }),
    ).toBeInTheDocument();
    partial.unmount();

    // Budget-capped empty barcode hides the SVG cleanly.
    apiMock.scpnTopology.mockResolvedValueOnce({
      ...TOPOLOGY,
      h0_bars: [],
      h1_bars: [],
      h0_count: 0,
      h1_count: null,
      h1_max_lifetime: null,
      phi_e: null,
      within_budget: false,
      truncated_by_budget: true,
    });
    const second = render(<ScpnPage />);
    expect(await screen.findByText("Capped (5.0 ms)")).toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: /persistence barcode/i }),
    ).not.toBeInTheDocument();
    second.unmount();

    // Topology fetch failure degrades gracefully without breaking the page.
    apiMock.scpnTopology.mockRejectedValueOnce(new Error("503"));
    const third = render(<ScpnPage />);
    expect(await screen.findByText("0.420")).toBeInTheDocument();
    expect(screen.queryByText("Vietoris-Rips topology (H0 / H1 & Φ_E)")).not.toBeInTheDocument();
    third.unmount();
  });
});
