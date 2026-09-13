// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the protocol audio screen
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as { id: string; email: string; display_name: string } | null,
  hydrated: true,
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }) }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/AudioResources", () => ({ AudioResources: ({ owner }: { owner: string }) => <div data-testid="resources">{owner}</div> }));
vi.mock("@/components/ProtocolAudioPanel", () => ({
  ProtocolAudioPanel: ({ kind, owner }: { kind: string; owner: string }) => <div data-testid="panel">{`${kind}:${owner}`}</div>,
}));

import ProtocolAudioPage from "./page";

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
});
afterEach(() => cleanup());

describe("ProtocolAudioPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<ProtocolAudioPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<ProtocolAudioPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("shows the safety notice, the allowance, the vagal player link and one panel per protocol", () => {
    render(<ProtocolAudioPage />);
    expect(screen.getByRole("heading", { name: "Protocol audio" })).toBeInTheDocument();
    expect(screen.getByText(/not medical treatment/)).toBeInTheDocument();
    expect(screen.getByTestId("resources")).toHaveTextContent("1");
    expect(screen.getByRole("link", { name: "open Vagal rhythms" })).toHaveAttribute("href", "/vagus");
    expect(screen.getAllByTestId("panel").map((panel) => panel.textContent)).toEqual(["gamma:1", "hrv:1", "tinnitus:1"]);
  });
});
