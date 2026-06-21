// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the entry redirect
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: null as null | { id: string },
  hydrated: true,
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }),
}));

import Home from "./page";

beforeEach(() => {
  router.replace.mockReset();
  authState.user = null;
  authState.hydrated = true;
});

describe("Home redirect", () => {
  it("sends a logged-out visitor to /login", () => {
    render(<Home />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("sends a logged-in visitor to /session", () => {
    authState.user = { id: "1" };
    render(<Home />);
    expect(router.replace).toHaveBeenCalledWith("/session");
  });

  it("does not redirect until the session has hydrated", () => {
    authState.hydrated = false;
    authState.user = { id: "1" };
    render(<Home />);
    expect(router.replace).not.toHaveBeenCalled();
  });
});
