// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for DualLensToggle mid-session switching and server sync
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({
  user: null as null | { id: string },
}));
const apiMock = vi.hoisted(() => ({
  setPreferenceProfile: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: authState.user }) }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import { clearLocalPresentationLens, usePresentationLens } from "@/lib/presentation-lens";
import { EvidencePill } from "./EvidencePill";
import { DualLensToggle } from "./DualLensToggle";

function Harness() {
  const lens = usePresentationLens();
  return (
    <div>
      <DualLensToggle />
      <EvidencePill evidence="esoteric_tradition" />
      <p data-testid="active-lens">{lens}</p>
      <audio data-testid="live-audio" />
    </div>
  );
}

afterEach(() => {
  cleanup();
  apiMock.setPreferenceProfile.mockReset();
  authState.user = null;
  localStorage.clear();
  clearLocalPresentationLens();
});

describe("DualLensToggle", () => {
  it("switches lenses instantaneously, persists to profile when signed in, and keeps EvidencePill & audio mounted", async () => {
    authState.user = { id: "u-lens" };
    apiMock.setPreferenceProfile.mockResolvedValue({});
    render(<Harness />);

    const audioBefore = screen.getByTestId("live-audio");
    expect(screen.getByTestId("active-lens")).toHaveTextContent("contemplative");
    expect(screen.getByText("Esoteric tradition")).toHaveAttribute(
      "data-evidence",
      "esoteric_tradition",
    );

    const instBtn = screen.getByRole("radio", { name: "Instrumentation" });
    const contBtn = screen.getByRole("radio", { name: "Contemplative" });
    expect(contBtn).toHaveAttribute("aria-checked", "true");
    expect(instBtn).toHaveAttribute("aria-checked", "false");

    // Clicking already-active radio is a no-op
    await userEvent.click(contBtn);
    expect(apiMock.setPreferenceProfile).not.toHaveBeenCalled();

    // Switching to Instrumentation persists and preserves the exact audio DOM node + EvidencePill
    await userEvent.click(instBtn);
    expect(screen.getByTestId("active-lens")).toHaveTextContent("instrumentation");
    expect(screen.getByTestId("live-audio")).toBe(audioBefore);
    expect(screen.getByText("Esoteric tradition")).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(apiMock.setPreferenceProfile).toHaveBeenCalledWith({
        presentation_lens: "instrumentation",
      }),
    );

    // Offline server error never blocks local switching back and surfaces sync-pending status
    apiMock.setPreferenceProfile.mockRejectedValueOnce(new Error("offline"));
    await userEvent.click(contBtn);
    expect(screen.getByTestId("active-lens")).toHaveTextContent("contemplative");
    expect(screen.getByTestId("live-audio")).toBe(audioBefore);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved locally; account sync pending.",
    );
  });

  it("switches locally without calling the server when signed out", async () => {
    authState.user = null;
    render(<DualLensToggle />);
    await userEvent.click(screen.getByRole("radio", { name: "Instrumentation" }));
    expect(screen.getByRole("radio", { name: "Instrumentation" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(apiMock.setPreferenceProfile).not.toHaveBeenCalled();
  });

  it("serialises rapid lens clicks and persists the final choice in strict order", async () => {
    authState.user = { id: "u-rapid" };
    const resolvers: Array<() => void> = [];
    const seen: string[] = [];
    apiMock.setPreferenceProfile.mockImplementation((body: { presentation_lens: string }) => {
      seen.push(body.presentation_lens);
      return new Promise((resolve) => {
        resolvers.push(() => resolve({}));
      });
    });

    render(<DualLensToggle />);
    const inst = screen.getByRole("radio", { name: "Instrumentation" });
    const cont = screen.getByRole("radio", { name: "Contemplative" });

    // Click Instrumentation -> starts first write; immediately click Contemplative then Instrumentation
    await userEvent.click(inst);
    await userEvent.click(cont);
    await userEvent.click(inst);

    // Only the first write is in-flight; the subsequent choices coalesce to the final selection
    expect(seen).toEqual(["instrumentation"]);
    resolvers[0]?.();
    await vi.waitFor(() => expect(seen).toEqual(["instrumentation", "instrumentation"]));
    resolvers[1]?.();
    await vi.waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    expect(inst).toHaveAttribute("aria-checked", "true");
  });
});
