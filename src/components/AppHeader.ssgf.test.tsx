// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Geometry navigation with actual account and membership operations
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { locks } from "node:worker_threads";
import { runtimeFetch, selectAccount, startRuntime, stopRuntime } from "../../tests/neuron-model-runtime";
import { AppHeader } from "./AppHeader";
import { MembershipAccessProvider } from "./MembershipAccessProvider";

beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  await startRuntime();
}, 120_000);
afterAll(async () => { await stopRuntime(); vi.unstubAllGlobals(); }, 120_000);
afterEach(() => { cleanup(); globalThis.fetch = runtimeFetch; selectAccount(0); });

it("shows actual tier eligibility, recovers a real failed membership read and preserves skip-link admission", async () => {
  selectAccount(2);
  let refuse = true, observed = 0;
  globalThis.fetch = async (input, options) => {
    const response = await runtimeFetch(input, options);
    if (String(input).split("?")[0].endsWith("/membership/capabilities")) {
      observed += 1; expect(response.status).toBe(200);
      if (refuse) throw new Error("Lost actual membership response");
    }
    return response;
  };
  const view = render(<PathnameContext value="/ssgf"><MembershipAccessProvider><AppHeader /><main>Geometry route</main></MembershipAccessProvider></PathnameContext>);
  await screen.findByText(/Membership could not be verified/, {}, { timeout: 10_000 });
  refuse = false;
  fireEvent.click(screen.getByRole("button", { name: "Retry membership" }));
  await waitFor(() => expect(screen.getByRole("navigation", { name: "Primary" }).querySelector('a[href="/devices"]')).toHaveTextContent("PREMIUM"), { timeout: 10_000 });
  expect(observed).toBe(2);
  expect(screen.getByText(/PRO plan feature · outside your current membership/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Compare the plans" })).toHaveAttribute("href", "/membership");
  const membership = screen.getByRole("link", { name: "Your membership" });
  expect(membership).toHaveTextContent("Membership");
  const nav = screen.getByRole("navigation", { name: "Primary" });
  const link = nav.querySelector('a[href="/ssgf"]')!;
  expect(link).toHaveAttribute("aria-current", "page"); expect(link).toHaveClass("nav-link");
  expect(nav.querySelector('a[href="/devices"]')).toHaveTextContent("PREMIUM");
  fireEvent.click(screen.getByRole("link", { name: "Skip to main content" }));
  await waitFor(() => expect(screen.getByRole("main")).toHaveFocus());
  view.rerender(<PathnameContext value="/profiles"><MembershipAccessProvider><AppHeader /></MembershipAccessProvider></PathnameContext>);
  fireEvent.click(screen.getByRole("link", { name: "Skip to main content" }));
  await act(async () => { await new Promise<void>((done) => requestAnimationFrame(() => done())); });
  expect(screen.queryByRole("main")).toBeNull();
  expect(link).toHaveAttribute("href", "/ssgf");
}, 30_000);

it("serialises actual sign-out requests, labels lost acknowledgements and confirms an explicit retry", async () => {
  let release!: () => void, received = 0;
  const held = new Promise<void>((done) => { release = done; });
  globalThis.fetch = async (input, options) => {
    const response = await runtimeFetch(input, options);
    if (String(input).endsWith("/auth/logout")) {
      received += 1; expect(response.status).toBe(200);
      if (received === 1) { await held; throw new Error("Lost actual sign-out acknowledgement"); }
    }
    return response;
  };
  render(<PathnameContext value="/ssgf"><MembershipAccessProvider><AppHeader /></MembershipAccessProvider></PathnameContext>);
  await screen.findByRole("link", { name: "Your membership" }, { timeout: 10_000 });
  const button = screen.getByRole("button", { name: "Sign out" });
  act(() => { fireEvent.click(button); fireEvent.click(button); });
  await waitFor(() => expect(received).toBe(1));
  expect(button).toBeDisabled(); release();
  await screen.findByRole("alert", {}, { timeout: 5000 });
  expect(button).toBeEnabled();
  fireEvent.click(button);
  await waitFor(() => expect(screen.queryByRole("link", { name: "Your membership" })).toBeNull(), { timeout: 5000 });
  expect(received).toBe(2);
}, 30_000);
