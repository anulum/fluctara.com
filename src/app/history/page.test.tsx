// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session-history route authentication tests
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "owner.1", email: "owner@fluctara.test", display_name: "Owner" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({ useAuth: () => authState }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => <header>Header</header> }));
vi.mock("@/components/SessionHistoryPanel", () => ({
  SessionHistoryPanel: () => <div>Owned history panel</div>,
}));

import HistoryPage from "./page";

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "owner.1", email: "owner@fluctara.test", display_name: "Owner" };
  authState.hydrated = true;
});

afterEach(cleanup);

describe("HistoryPage", () => {
  it("renders the owner-only history surface", () => {
    render(<HistoryPage />);
    expect(screen.getByRole("heading", { name: "Session history and recovery" })).toBeInTheDocument();
    expect(screen.getByText("Owned history panel")).toBeInTheDocument();
  });

  it("redirects an unauthenticated caller", () => {
    authState.user = null;
    render(<HistoryPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });
});
