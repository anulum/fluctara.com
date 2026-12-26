// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Changing and cancelling a paid membership against the real billing routes
import { locks } from "node:worker_threads";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MembershipAccessProvider } from "@/components/MembershipAccessProvider";
import { api } from "@/lib/api";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
import { selectAccount, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { recordingRouter } from "../../../tests/recording-router";
import MembershipPage from "./page";

// The order of the accounts in the server's own fixture.
const [MEMBER, STRAY, NEWCOMER, OUTAGE] = [0, 1, 2, 3];
// The third account of the common fixture is on the Free plan.
const FREE = 2;
const PORTAL = "https://polar.sh/fluctara/portal?customer_session_token=polar_cst_1";
const here = window.location;

// The session is read under a lock that jsdom does not offer, so the page uses the lock manager of Node.
const previousLocks = Object.getOwnPropertyDescriptor(navigator, "locks");
beforeAll(() => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
});
afterAll(() => {
  if (previousLocks) Object.defineProperty(navigator, "locks", previousLocks);
  else Reflect.deleteProperty(navigator, "locks");
});
// The test page cannot leave its address, so a plain URL receives the destination.
beforeEach(() => {
  Object.defineProperty(window, "location", { value: new URL(here.href), writable: true });
});
afterEach(async () => {
  cleanup();
  await act(waitForRuntimeRequests);
  Object.defineProperty(window, "location", { value: here, writable: true });
});

/** Open the page as one of the accounts, as after a sign-in in another tab. */
function open(account: number) {
  selectAccount(account);
  const epoch = { id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" };
  localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify(epoch));
  const { router } = recordingRouter();
  return render(
    <AppRouterContext value={router}>
      <PathnameContext value="/membership">
        <MembershipAccessProvider><MembershipPage /></MembershipAccessProvider>
      </PathnameContext>
    </AppRouterContext>,
  );
}

describe("a server with the payment provider", () => {
  beforeAll(() => startRuntime("tests/e2e/serve_membership_runtime.py"), 120_000);
  afterAll(stopRuntime, 120_000);

  it.each(["Change to pro", "Open your page at Polar"])("leads a member to the page at the provider: %s", async (name) => {
    open(MEMBER);
    expect(await screen.findByText(/Paid subscription: PREMIUM · active · renews /)).toBeVisible();
    const button = await screen.findByRole("button", { name });
    expect(screen.queryByRole("button", { name: /^Upgrade/ })).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(button).toBeDisabled();
    await act(waitForRuntimeRequests);
    expect(window.location.href).toBe(PORTAL);
    expect(button).toBeDisabled();
  }, 60_000);

  it("stays on the page when the member has left before the address arrives", async () => {
    const { unmount } = open(MEMBER);
    fireEvent.click(await screen.findByRole("button", { name: "Change to pro" }));
    unmount();
    await act(waitForRuntimeRequests);
    expect(window.location.href).toBe(here.href);
  }, 60_000);

  it("refuses a page of the provider that lies on another site", async () => {
    open(STRAY);
    fireEvent.click(await screen.findByRole("button", { name: "Open your page at Polar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The payment provider returned an unexpected address");
    expect(window.location.href).toBe(here.href);
  }, 60_000);

  it("says that the provider cannot be asked and lets the member try again", async () => {
    open(OUTAGE);
    const button = await screen.findByRole("button", { name: "Change to pro" });
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(button).toBeEnabled();
    expect(window.location.href).toBe(here.href);
  }, 60_000);

  it("opens a checkout for an account that never paid", async () => {
    open(NEWCOMER);
    const button = await screen.findByRole("button", { name: "Upgrade to premium" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.queryByRole("button", { name: "Open your page at Polar" })).not.toBeInTheDocument();
    fireEvent.click(button);
    await act(waitForRuntimeRequests);
    expect(window.location.href).toBe("https://polar.sh/checkout/polar_c_1");
  }, 60_000);

  // The last test, because it changes the membership that the first ones use.
  it("shows how long a cancelled membership lasts", async () => {
    open(MEMBER);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel subscription" }));
    const period = await screen.findByText(/active · cancelled, access until /);
    const { current_period_end } = await api.billingSubscription();
    expect(period).toHaveTextContent(`access until ${current_period_end?.slice(0, 10)}`);
    expect(screen.queryByRole("button", { name: "Cancel subscription" })).not.toBeInTheDocument();
    expect(screen.getByText("premium", { selector: "p.uppercase" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Open your page at Polar" })).toBeEnabled();
  }, 60_000);
});

describe("a server in demo mode", () => {
  beforeAll(() => startRuntime(), 120_000);
  afterAll(stopRuntime, 120_000);

  it("keeps the plan of a cancelled membership until its period ends", async () => {
    open(FREE);
    const button = await screen.findByRole("button", { name: "Upgrade to premium" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel subscription" }));
    expect(await screen.findByText(/Paid subscription: PREMIUM · canceled · period ends \d{4}-\d{2}-\d{2}$/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Open your page at Polar" })).not.toBeInTheDocument();
    expect(window.location.href).toBe(here.href);
    const form = screen.getByRole("link", { name: "Withdraw from contract here" });
    expect(await (await fetch((form as HTMLAnchorElement).href)).text()).toContain("Confirm withdrawal");
  }, 60_000);
});
