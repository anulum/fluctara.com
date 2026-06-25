// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the client provider boundary
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Providers } from "./Providers";

describe("Providers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders its children", () => {
    render(
      <Providers>
        <span>child content</span>
      </Providers>,
    );
    expect(screen.getByText("child content")).toBeInTheDocument();
  });

  it("registers the production service worker on secure origins", async () => {
    const register = vi.fn().mockResolvedValue(undefined);
    const originalServiceWorker = navigator.serviceWorker;
    const originalIsSecureContext = window.isSecureContext;

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register },
    });
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: true,
    });

    render(
      <Providers>
        <span>pwa shell</span>
      </Providers>,
    );

    expect(await screen.findByText("pwa shell")).toBeInTheDocument();
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" });

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: originalServiceWorker,
    });
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: originalIsSecureContext,
    });
  });
});
