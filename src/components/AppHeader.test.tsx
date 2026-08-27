// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the shared application header
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  logout: vi.fn(),
}));
const nav = vi.hoisted(() => ({ pathname: "/session" }));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, logout: authState.logout }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { AppHeader } from "./AppHeader";

afterEach(() => {
  cleanup();
  authState.logout.mockReset();
  localStorage.clear();
});

describe("AppHeader", () => {
  it("renders every nav link and marks the active route", () => {
    nav.pathname = "/studio";
    render(<AppHeader />);
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Fluctara" })).toHaveAttribute(
      "href",
      "/session",
    );
    expect(screen.getByRole("link", { name: "Studio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Session" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(screen.getByRole("link", { name: "Experiments" })).toHaveAttribute(
      "href",
      "/experiments",
    );
    expect(screen.getByRole("link", { name: "Mixer" })).toHaveAttribute(
      "href",
      "/mixer",
    );
    expect(screen.getByRole("link", { name: "Setup" })).toHaveAttribute(
      "href",
      "/onboarding",
    );
    expect(screen.getByRole("link", { name: "Discover" })).toHaveAttribute(
      "href",
      "/discover",
    );
    expect(screen.getByRole("link", { name: "Plans" })).toHaveAttribute(
      "href",
      "/plans",
    );
    expect(screen.getByRole("link", { name: "Sound presets" })).toHaveAttribute(
      "href",
      "/sound-presets",
    );
    expect(screen.getByRole("link", { name: "Biofeedback" })).toHaveAttribute(
      "href",
      "/closedloop",
    );
    expect(screen.getByRole("link", { name: "Devices" })).toHaveAttribute(
      "href",
      "/devices",
    );
    expect(screen.getByRole("link", { name: "Membership" })).toHaveAttribute(
      "href",
      "/membership",
    );
    expect(screen.getByRole("link", { name: "Rewards" })).toHaveAttribute(
      "href",
      "/rewards",
    );
    expect(screen.getByRole("link", { name: "Therapy" })).toHaveAttribute(
      "href",
      "/therapy",
    );
    expect(screen.getByRole("link", { name: "Mood" })).toHaveAttribute(
      "href",
      "/mood",
    );
    expect(screen.getByRole("link", { name: "Breathe" })).toHaveAttribute(
      "href",
      "/breathe",
    );
    expect(screen.getByRole("link", { name: "Generate" })).toHaveAttribute(
      "href",
      "/generator",
    );
    expect(screen.getByRole("link", { name: "Gamma" })).toHaveAttribute(
      "href",
      "/gamma",
    );
    expect(screen.getByRole("link", { name: "Space" })).toHaveAttribute(
      "href",
      "/spaceweather",
    );
    expect(screen.getByRole("link", { name: "Language" })).toHaveAttribute(
      "href",
      "/language",
    );
    expect(screen.getByRole("link", { name: "Security" })).toHaveAttribute(
      "href",
      "/security",
    );
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "/privacy",
    );
  });

  it("marks the canonical sound-presets link active on the legacy route", () => {
    nav.pathname = "/profiles";
    render(<AppHeader />);
    expect(screen.getByRole("link", { name: "Sound presets" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("shows the user name and signs out", async () => {
    nav.pathname = "/session";
    authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
    const user = userEvent.setup();
    render(<AppHeader />);
    expect(screen.getByText("Tester")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(authState.logout).toHaveBeenCalledTimes(1);
  });

  it("scrolls the navigation rail with desktop arrow controls", async () => {
    nav.pathname = "/session";
    const user = userEvent.setup();
    const scrollBy = vi.fn();
    const originalScrollBy = HTMLElement.prototype.scrollBy;
    HTMLElement.prototype.scrollBy = scrollBy;

    render(<AppHeader />);
    await user.click(screen.getByRole("button", { name: "Scroll navigation right" }));
    await user.click(screen.getByRole("button", { name: "Scroll navigation left" }));

    expect(scrollBy).toHaveBeenNthCalledWith(1, { left: 280, behavior: "smooth" });
    expect(scrollBy).toHaveBeenNthCalledWith(2, { left: -280, behavior: "smooth" });

    HTMLElement.prototype.scrollBy = originalScrollBy;
  });

  it("uses instant navigation scrolling when reduced motion is active", async () => {
    const user = userEvent.setup();
    const scrollBy = vi.fn();
    const originalScrollBy = HTMLElement.prototype.scrollBy;
    HTMLElement.prototype.scrollBy = scrollBy;
    document.documentElement.dataset.reduceMotion = "true";

    render(<AppHeader />);
    await user.click(screen.getByRole("button", { name: "Scroll navigation right" }));
    expect(scrollBy).toHaveBeenCalledWith({ left: 280, behavior: "auto" });

    document.documentElement.removeAttribute("data-reduce-motion");
    HTMLElement.prototype.scrollBy = originalScrollBy;
  });

  it("provides a skip link that focuses the route main region", async () => {
    const frame = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((callback) => {
        callback(0);
        return 1;
      });
    render(
      <>
        <AppHeader />
        <main>Page content</main>
      </>,
    );
    await userEvent.setup().click(screen.getByRole("link", { name: "Skip to main content" }));
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).toHaveFocus();
    frame.mockRestore();
  });

  it("localizes the navigation scroll controls", () => {
    localStorage.setItem("fluctara_language", "sk");
    render(<AppHeader />);
    expect(
      screen.getByRole("button", { name: "Posunúť navigáciu doprava" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Posunúť navigáciu doľava" }),
    ).toBeInTheDocument();
  });

  it("renders Slovak navigation and account actions when Slovak is selected", () => {
    localStorage.setItem("fluctara_language", "sk");
    nav.pathname = "/language";
    render(<AppHeader />);
    expect(screen.getByRole("link", { name: "Jazyk" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Bezpečnosť" })).toHaveAttribute(
      "href",
      "/security",
    );
    expect(screen.getByRole("link", { name: "Súkromie" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "Sedenie" })).toHaveAttribute(
      "href",
      "/session",
    );
    expect(screen.getByRole("link", { name: "Experimenty" })).toHaveAttribute(
      "href",
      "/experiments",
    );
    expect(screen.getByRole("button", { name: "Odhlásiť" })).toBeInTheDocument();
  });

  it("omits the user name when signed out", () => {
    authState.user = null;
    render(<AppHeader />);
    expect(screen.queryByText("Tester")).not.toBeInTheDocument();
  });

  it("carries the colour-theme toggle next to the account actions", async () => {
    const user = userEvent.setup();
    render(<AppHeader />);
    const toggle = screen.getByRole("button", { name: "Switch to light theme" });
    await user.click(toggle);
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    ).toBeInTheDocument();
    document.documentElement.removeAttribute("data-theme");
  });
});
