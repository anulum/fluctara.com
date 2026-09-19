// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Visual gallery page and recovery tests
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({ visualCatalogue: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }) }));
vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));

import VisualsPage from "./page";

const catalogue = {
  schema: "fluctara.visual-gallery.v1",
  implementation_version: "0.2.0",
  figures: [{ id: "lissajous", title: "Lissajous", category: "signal", implementation: "lissajous", render_path: "server", sale_state: "deliverable", export_allowed: true, note: "Left channel on X, right on Y." }],
  schemes: [],
  modulations: [],
  proposed_figures: [],
  qualified_output_available: false,
  qualified_output_reason: "No display qualification.",
};

beforeEach(() => {
  router.replace.mockReset();
  apiMock.visualCatalogue.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
});
afterEach(() => cleanup());

describe("VisualsPage", () => {
  it("does not fetch before hydration or for an unauthenticated visitor", () => {
    authState.hydrated = false;
    render(<VisualsPage />);
    expect(apiMock.visualCatalogue).not.toHaveBeenCalled();
    cleanup();
    authState.hydrated = true;
    authState.user = null;
    render(<VisualsPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
    expect(apiMock.visualCatalogue).not.toHaveBeenCalled();
  });

  it("loads the read-only API projection into the gallery", async () => {
    apiMock.visualCatalogue.mockResolvedValue(catalogue);
    render(<VisualsPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading visual definitions");
    expect(await screen.findByRole("heading", { name: "Lissajous" })).toBeInTheDocument();
    expect(apiMock.visualCatalogue).toHaveBeenCalledOnce();
  });

  it("keeps a failed catalogue inert and offers a keyboard-reachable retry", async () => {
    const user = userEvent.setup();
    apiMock.visualCatalogue.mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(catalogue);
    render(<VisualsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Offline");
    expect(screen.queryByRole("heading", { name: "Lissajous" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry loading" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Lissajous" })).toBeInTheDocument());
    expect(apiMock.visualCatalogue).toHaveBeenCalledTimes(2);
  });

  it("handles an untyped failure without showing a stale catalogue", async () => {
    apiMock.visualCatalogue.mockRejectedValue("network unavailable");
    render(<VisualsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Visual definitions could not be loaded");
    expect(screen.queryByRole("heading", { name: "Lissajous" })).not.toBeInTheDocument();
  });

  it("ignores a response that arrives after the route unmounts", async () => {
    let resolveCatalogue!: (value: typeof catalogue) => void;
    apiMock.visualCatalogue.mockReturnValue(new Promise((resolve) => { resolveCatalogue = resolve; }));
    const view = render(<VisualsPage />);
    expect(apiMock.visualCatalogue).toHaveBeenCalledOnce();
    view.unmount();
    await act(async () => { resolveCatalogue(catalogue); });
    expect(screen.queryByRole("heading", { name: "Lissajous" })).not.toBeInTheDocument();
  });

  it("ignores a failure that arrives after the route unmounts", async () => {
    let rejectCatalogue!: (reason: Error) => void;
    apiMock.visualCatalogue.mockReturnValue(new Promise((_resolve, reject) => { rejectCatalogue = reject; }));
    const view = render(<VisualsPage />);
    expect(apiMock.visualCatalogue).toHaveBeenCalledOnce();
    view.unmount();
    await act(async () => { rejectCatalogue(new Error("Late failure")); });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
