// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the multi-carrier mixer screen
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { settlePage } from "../../../tests/settle-page";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const genMock = vi.hoisted(() => ({ generateAudio: vi.fn() }));
const mixerMock = vi.hoisted(() => ({ downloadBlob: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/AudioPlayer", () => ({
  AudioPlayer: ({ src }: { src: string | null }) => <div data-testid="player">{src}</div>,
}));
vi.mock("@/lib/generators", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/generators")>();
  return { ...actual, generateAudio: genMock.generateAudio };
});
vi.mock("@/lib/mixer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/mixer")>();
  return { ...actual, downloadBlob: mixerMock.downloadBlob };
});

import MixerPage from "./page";

function carrierCount() {
  return screen.getAllByLabelText(/Carrier \d+ type/).length;
}

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  genMock.generateAudio.mockResolvedValue(new Blob(["wav"]));
  mixerMock.downloadBlob.mockReset();
  global.URL.createObjectURL = vi.fn(() => "blob:mix");
  global.URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  genMock.generateAudio.mockReset();
});

/**
 * The arguments of the one render request, read once its audio is in the player. The page
 * fingerprints a request asynchronously, so it can leave after the click has resolved.
 */
const renderRequest = async () => {
  await screen.findByTestId("player");
  expect(genMock.generateAudio).toHaveBeenCalledTimes(1);
  return genMock.generateAudio.mock.calls[0];
};

describe("MixerPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<MixerPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration before redirecting an unresolved session", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<MixerPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("seeds a binaural and an isochronic carrier", async () => {
    render(<MixerPage />);
    expect(carrierCount()).toBe(2);
    // The isochronic row labels its beat input as a pulse.
    expect(screen.getByText("Pulse (Hz)")).toBeInTheDocument();
    await settlePage();
  });

  it("adds and removes carriers but never drops below one", async () => {
    const user = userEvent.setup();
    render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "+ binaural" }));
    expect(carrierCount()).toBe(3);
    const removes = screen.getAllByRole("button", { name: /Remove carrier/ });
    await user.click(removes[0]);
    expect(carrierCount()).toBe(2);
    await user.click(screen.getAllByRole("button", { name: /Remove carrier/ })[0]);
    expect(carrierCount()).toBe(1);
    // The lone carrier's remove button is disabled.
    expect(screen.getByRole("button", { name: /Remove carrier/ })).toBeDisabled();
  });

  it("sends a typed duration and falls back to the standard preset for an unknown quality", async () => {
    const user = userEvent.setup();
    render(<MixerPage />);
    const duration = screen.getByLabelText("Duration (s)");
    await user.clear(duration);
    await user.type(duration, "90");
    await user.selectOptions(screen.getByLabelText("Quality"), "Studio");
    fireEvent.change(screen.getByLabelText("Quality"), { target: { value: "Unknown" } });
    await user.click(screen.getByRole("button", { name: "Render mix" }));
    const [, body] = await renderRequest();
    expect(body).toMatchObject({ duration_s: 90, sample_rate: 44100, bit_depth: 16 });
  });

  it("stops adding carriers at the server limit of 32", async () => {
    const user = userEvent.setup();
    render(<MixerPage />);
    const addBinaural = screen.getByRole("button", { name: "+ binaural" });
    for (let added = 0; added < 30; added += 1) {
      await user.click(addBinaural);
    }
    expect(carrierCount()).toBe(32);
    expect(addBinaural).toBeDisabled();
    expect(screen.getByRole("button", { name: "+ isochronic" })).toBeDisabled();
    expect(screen.getByText(/Layer up to 32 binaural and isochronic carriers/)).toBeInTheDocument();
  });

  it("renders the stereo mix into the player", async () => {
    const user = userEvent.setup();
    render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "Render mix" }));
    // The request is fingerprinted asynchronously before it is sent, so the call can
    // land after the click resolves: wait for it rather than asserting at once.
    await waitFor(() => expect(genMock.generateAudio).toHaveBeenCalledTimes(1));
    const [endpoint, body] = genMock.generateAudio.mock.calls[0];
    expect(endpoint).toBe("mix");
    expect((body.carriers as unknown[]).length).toBe(2);
    expect(body).toMatchObject({ master_amplitude: 0.85, ramp_seconds: 2 });
    expect(await screen.findByTestId("player")).toHaveTextContent("blob:mix");
  });

  it("shows the server queue position while an accepted mix is still rendering", async () => {
    const user = userEvent.setup();
    let finish: (blob: Blob) => void = () => undefined;
    genMock.generateAudio.mockImplementation(
      (_endpoint, _body, _signal, _intent, _owner, onProgress: (update: unknown) => void) => {
        onProgress({ operation: "a".repeat(32), state: "queued", queuedAhead: 2 });
        return new Promise<Blob>((resolve) => {
          finish = resolve;
        });
      },
    );
    render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "Render mix" }));
    expect(await screen.findByText("Queued · 2 renders ahead…")).toHaveAttribute("role", "status");
    finish(new Blob(["wav"]));
    expect(await screen.findByTestId("player")).toHaveTextContent("blob:mix");
    expect(screen.queryByText(/Queued ·/)).not.toBeInTheDocument();
  });

  it("downloads the multichannel ZIP", async () => {
    const user = userEvent.setup();
    render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "Render channels (ZIP)" }));
    await waitFor(() =>
      expect(genMock.generateAudio).toHaveBeenCalledWith(
        "multichannel",
        expect.objectContaining({ carriers: expect.any(Array) }),
        expect.any(AbortSignal),
        expect.any(String),
        "1",
        expect.any(Function),
      ),
    );
    await waitFor(() =>
      expect(mixerMock.downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "multichannel.zip"),
    );
    // The ZIP path never mounts the inline player.
    expect(screen.queryByTestId("player")).not.toBeInTheDocument();
  });

  it("switches a carrier type and sends the type-specific fields", async () => {
    const user = userEvent.setup();
    render(<MixerPage />);
    // Flip the first (binaural) carrier to isochronic.
    await user.selectOptions(screen.getByLabelText("Carrier 1 type"), "isochronic");
    await user.click(screen.getByRole("button", { name: "Render mix" }));
    const [, body] = await renderRequest();
    const first = (body.carriers as Record<string, unknown>[])[0];
    expect(first.type).toBe("isochronic");
    expect(first).toHaveProperty("duty_cycle");
    expect(first).not.toHaveProperty("phase_offset");
  });

  it("shows an error when the mix render fails", async () => {
    genMock.generateAudio.mockRejectedValue(new Error("engine down"));
    const user = userEvent.setup();
    render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "Render mix" }));
    expect(await screen.findByText("engine down")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Render mix" })).toBeEnabled();
  });

  it("flows edited carrier and mix settings into the request body", async () => {
    const user = userEvent.setup();
    render(<MixerPage />);

    const carrierHz = screen.getByLabelText("Carrier 1 frequency");
    await user.clear(carrierHz);
    await user.type(carrierHz, "528");
    const beat = screen.getByLabelText("Carrier 1 beat");
    await user.clear(beat);
    await user.type(beat, "7");
    const amplitude = screen.getByLabelText("Carrier 1 amplitude");
    await user.clear(amplitude);
    await user.type(amplitude, "0.4");

    const duty = screen.getByLabelText("Carrier 2 Duty");
    await user.clear(duty);
    await user.type(duty, "0.3");

    const master = screen.getByLabelText("Master amplitude");
    await user.clear(master);
    await user.type(master, "0.5");
    const ramp = screen.getByLabelText("Ramp (s)");
    await user.clear(ramp);
    await user.type(ramp, "4");
    await user.selectOptions(screen.getByLabelText("Quality"), "Studio");

    await user.click(screen.getByRole("button", { name: "Render mix" }));
    const [, body] = await renderRequest();
    const first = (body.carriers as Record<string, unknown>[])[0];
    expect(first).toEqual({ type: "binaural", carrier_hz: 528, beat_hz: 7, amplitude: 0.4 });
    const second = (body.carriers as Record<string, unknown>[])[1];
    expect(second).toMatchObject({ type: "isochronic", duty_cycle: 0.3 });
    expect(screen.queryByLabelText("Carrier 1 Phase")).not.toBeInTheDocument();
    expect(body).toMatchObject({
      master_amplitude: 0.5,
      ramp_seconds: 4,
      sample_rate: 96000,
      bit_depth: 24,
    });
  });

  it("floors a cleared duration to one second", async () => {
    const user = userEvent.setup();
    render(<MixerPage />);
    const duration = screen.getByLabelText("Duration (s)");
    await user.clear(duration);
    await user.click(screen.getByRole("button", { name: "Render mix" }));
    const [, body] = await renderRequest();
    expect(body).toMatchObject({ duration_s: 1 });
  });

  it("shows an error when the multichannel render fails", async () => {
    genMock.generateAudio.mockRejectedValue(new Error("zip exploded"));
    const user = userEvent.setup();
    render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "Render channels (ZIP)" }));
    expect(await screen.findByText("zip exploded")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Render channels (ZIP)" })).toBeEnabled();
    expect(mixerMock.downloadBlob).not.toHaveBeenCalled();
  });

  it("falls back to a generic message for a non-Error rejection", async () => {
    genMock.generateAudio.mockRejectedValue("boom");
    const user = userEvent.setup();
    render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "Render mix" }));
    expect(await screen.findByText("Mix failed")).toBeInTheDocument();
  });

  it("disables the controls and shows progress while a mix is in flight", async () => {
    let resolve: (blob: Blob) => void = () => undefined;
    genMock.generateAudio.mockReturnValue(
      new Promise<Blob>((r) => {
        resolve = r;
      }),
    );
    const user = userEvent.setup();
    render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "Render mix" }));
    const mixing = await screen.findByRole("button", { name: "Mixing…" });
    expect(mixing).toBeDisabled();
    expect(screen.getByRole("button", { name: "Render channels (ZIP)" })).toBeDisabled();
    resolve(new Blob(["wav"]));
    expect(await screen.findByRole("button", { name: "Render mix" })).toBeEnabled();
  });

  it("revokes the previous preview when the mix is re-rendered", async () => {
    const user = userEvent.setup();
    render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "Render mix" }));
    expect(await screen.findByTestId("player")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Render mix" }));
    await waitFor(() => expect(global.URL.revokeObjectURL).toHaveBeenCalledWith("blob:mix"));
    expect(await screen.findByRole("button", { name: "Render mix" })).toBeEnabled();
  });

  it("shows progress while a multichannel render is in flight", async () => {
    let resolve: (blob: Blob) => void = () => undefined;
    genMock.generateAudio.mockReturnValue(
      new Promise<Blob>((r) => {
        resolve = r;
      }),
    );
    const user = userEvent.setup();
    render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "Render channels (ZIP)" }));
    expect(await screen.findByRole("button", { name: "Rendering…" })).toBeDisabled();
    resolve(new Blob(["zip"]));
    await screen.findByRole("button", { name: "Render channels (ZIP)" });
  });

  it("falls back to a generic message for a non-Error ZIP rejection", async () => {
    genMock.generateAudio.mockRejectedValue("kaboom");
    const user = userEvent.setup();
    render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "Render channels (ZIP)" }));
    expect(await screen.findByText("Multichannel render failed")).toBeInTheDocument();
  });

  it("revokes the preview object URL on unmount", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<MixerPage />);
    await user.click(screen.getByRole("button", { name: "Render mix" }));
    expect(await screen.findByTestId("player")).toBeInTheDocument();
    unmount();
    expect(global.URL.revokeObjectURL).toHaveBeenCalledWith("blob:mix");
  });
});
