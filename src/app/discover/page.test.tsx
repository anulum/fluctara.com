// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the discover (capability map) screen
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNAVAILABLE_COUNT, FEATURES } from "@/lib/features";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

import DiscoverPage from "./page";

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
});
afterEach(() => cleanup());

describe("DiscoverPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<DiscoverPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<DiscoverPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("renders live features as links and locked features without a link", () => {
    render(<DiscoverPage />);
    // A known live feature links to its route.
    expect(screen.getByRole("link", { name: /Mood journal/ })).toHaveAttribute("href", "/mood");
    // A known coming-soon feature is present but NOT a link.
    expect(screen.getByText("AI coach")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /AI coach/ })).not.toBeInTheDocument();
  });

  it("labels every unavailable feature with its blocker", () => {
    render(<DiscoverPage />);
    expect(screen.getAllByText("Unavailable").length).toBe(UNAVAILABLE_COUNT);
    // The AI coach card states what it needs.
    expect(screen.getByText(/language model integration/)).toBeInTheDocument();
  });

  it("labels experimental features as lab rather than asserting live readiness", () => {
    render(<DiscoverPage />);
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
    expect(screen.getAllByText("Lab · setup required").length).toBe(FEATURES.filter((f) => f.status === "lab").length);
  });

  it("does not promise that upgrading activates unavailable capabilities", () => {
    render(<DiscoverPage />);
    expect(screen.getByText(/upgrading does not activate them/)).toBeInTheDocument();
  });

  it("groups features under category headings", () => {
    render(<DiscoverPage />);
    const practice = screen.getByRole("heading", { name: "Practice" });
    expect(practice).toBeInTheDocument();
    // The Practice section contains the Session live card.
    const section = practice.closest("section")!;
    expect(within(section).getByText("Session")).toBeInTheDocument();
  });
});
