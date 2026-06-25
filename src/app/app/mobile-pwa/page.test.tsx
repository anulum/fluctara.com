// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the old installed-PWA compatibility route.
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import MobilePwaCompatibilityPage from "./page";

const router = {
  replace: vi.fn(),
};

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    className,
  }: {
    children: React.ReactNode;
    href: string;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

describe("/app/mobile-pwa compatibility route", () => {
  it("moves installed old-PWA launches to the current session route", async () => {
    render(<MobilePwaCompatibilityPage />);

    expect(
      await screen.findByRole("heading", { name: "Opening Fluctara" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue" })).toHaveAttribute(
      "href",
      "/session",
    );
    expect(router.replace).toHaveBeenCalledWith("/session");
  });
});
