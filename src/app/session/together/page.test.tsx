// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for /session/together page auth hydration, SSR fallback, and account remount
import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LANGUAGE, setInterfaceLanguage } from "@/lib/i18n";

const authState = {
  user: null as { id: string; email: string; display_name: string } | null,
  hydrated: false,
  logout: vi.fn(async () => {}),
};

vi.mock("next/navigation", () => ({ usePathname: () => "/session/together" }));
vi.mock("@/lib/auth", () => ({ useAuth: () => authState }));

import TogetherSessionPage from "./page";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setInterfaceLanguage(DEFAULT_LANGUAGE);
});

describe("TogetherSessionPage", () => {
  it("renders English fallback during static rendering without browser storage", () => {
    authState.hydrated = false;
    authState.user = null;
    vi.stubGlobal("window", undefined);
    try {
      expect(setInterfaceLanguage("sk")).toBe("sk");
      expect(renderToString(<TogetherSessionPage />)).toContain("Listen together");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows checking state, sign-in link when anonymous, and workspace when signed in", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ protocols: [], invitations: [], rooms: [], friends: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    authState.hydrated = false;
    authState.user = null;
    const { rerender } = render(<TogetherSessionPage />);
    expect(screen.getByText("Checking account…")).toBeInTheDocument();

    authState.hydrated = true;
    rerender(<TogetherSessionPage />);
    expect(screen.getByRole("link", { name: "Sign in to listen together" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.getByRole("link", { name: "Back to solo session" })).toHaveAttribute(
      "href",
      "/session",
    );

    authState.user = { id: "u1", email: "ada@example.test", display_name: "" };
    rerender(<TogetherSessionPage />);
    expect(await screen.findByLabelText("Your name in the room")).toHaveValue("ada@example.test");

    authState.user = { id: "u2", email: "bram@example.test", display_name: "Bram" };
    rerender(<TogetherSessionPage />);
    expect(await screen.findByLabelText("Your name in the room")).toHaveValue("Bram");
  });
});
