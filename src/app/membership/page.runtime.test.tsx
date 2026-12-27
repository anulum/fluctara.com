// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Changing and cancelling a paid membership against the real billing routes
import { locks } from "node:worker_threads";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MembershipAccessProvider } from "@/components/MembershipAccessProvider";
import { api } from "@/lib/api";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
import { runtimeFetch, selectAccount, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { recordingRouter } from "../../../tests/recording-router";
import MembershipPage from "./page";

// The order of the accounts in the server's own fixture.
const [MEMBER, STRAY, NEWCOMER, OUTAGE, BUYER, RETURNER] = [0, 1, 2, 3, 4, 5];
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
  globalThis.fetch = runtimeFetch;
  Object.defineProperty(window, "location", { value: here, writable: true });
});

/** Open the page as one of the accounts, as after a sign-in in another tab. */
function open(account: number, rights = true) {
  selectAccount(account);
  const epoch = { id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" };
  localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify(epoch));
  return show(rights);
}

/** Show the page to the account that the application knows already. */
function show(rights = true) {
  const { router } = recordingRouter();
  return render(
    <AppRouterContext value={router}>
      <PathnameContext value="/membership">
        {rights ? <MembershipAccessProvider><MembershipPage /></MembershipAccessProvider> : <MembershipPage />}
      </PathnameContext>
    </AppRouterContext>,
  );
}

/** Run a check in a time zone where an instant falls on another day than in UTC. */
async function onAnotherDay(instant: string, check: (day: string) => Promise<void>) {
  const zone = process.env.TZ;
  process.env.TZ = new Date(instant).getUTCHours() < 12 ? "Etc/GMT+12" : "Etc/GMT-12";
  try {
    const day = new Date(instant).toLocaleDateString("sv-SE");
    expect(day).not.toBe(new Date(instant).toISOString().slice(0, 10));
    await check(day);
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
}

describe("a server with the payment provider", () => {
  beforeAll(() => startRuntime("tests/e2e/serve_membership_runtime.py"));
  afterAll(stopRuntime);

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
  });

  it("stays on the page when the member has left before the address arrives", async () => {
    const { unmount } = open(MEMBER);
    fireEvent.click(await screen.findByRole("button", { name: "Change to pro" }));
    unmount();
    await act(waitForRuntimeRequests);
    expect(window.location.href).toBe(here.href);
  });

  it("refuses a page of the provider that lies on another site", async () => {
    open(STRAY);
    fireEvent.click(await screen.findByRole("button", { name: "Open your page at Polar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The payment provider returned an unexpected address");
    expect(window.location.href).toBe(here.href);
  });

  it("says that the provider cannot be asked and lets the member try again", async () => {
    open(OUTAGE);
    const button = await screen.findByRole("button", { name: "Change to pro" });
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(button).toBeEnabled();
    expect(window.location.href).toBe(here.href);
  });

  it("opens a checkout for an account that never paid", async () => {
    open(NEWCOMER);
    const button = await screen.findByRole("button", { name: "Upgrade to premium" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.queryByRole("button", { name: "Open your page at Polar" })).not.toBeInTheDocument();
    let orders = 0;
    globalThis.fetch = async (input, init) => {
      const answer = await runtimeFetch(input, init);
      if (new URL(answer.url).pathname === "/api/v1/billing/checkout/session") orders += 1;
      return answer;
    };
    // The second click comes before the page is drawn again with its buttons disabled.
    act(() => {
      button.click();
      button.click();
    });
    await act(waitForRuntimeRequests);
    expect(window.location.href).toBe("https://polar.sh/checkout/polar_c_1");
    expect(orders).toBe(1);
  });

  it("leads a member to the page at the provider while the rights of the account are unknown", async () => {
    open(MEMBER, false);
    const button = await screen.findByRole("button", { name: "Open your page at Polar" });
    fireEvent.click(button);
    await act(waitForRuntimeRequests);
    expect(window.location.href).toBe(PORTAL);
    // On the way back there is no plan to ask for, only the payment.
    act(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
    expect(button).toBeEnabled();
    await act(waitForRuntimeRequests);
    expect(screen.getByText(/Paid subscription: PREMIUM/)).toBeVisible();
  });

  it("shows the membership that the account bought elsewhere meanwhile", async () => {
    const [offline, online] = [open(BUYER), open(BUYER)].map(({ container }) => within(container));
    for (const tab of [offline, online]) {
      await waitFor(() => expect(tab.getByRole("button", { name: "Upgrade to premium" })).toBeEnabled());
      expect(tab.getByText("free", { selector: "p.uppercase" })).toBeVisible();
    }
    await api.createCheckout("PREMIUM", "monthly");

    // The connection of one tab ends after the refusal, which stays in view until the member tries again.
    let refused = false;
    globalThis.fetch = async (input, init) => {
      if (refused) throw new TypeError("Failed to fetch");
      const answer = await runtimeFetch(input, init);
      refused = answer.status === 409;
      return answer;
    };
    fireEvent.click(offline.getByRole("button", { name: "Upgrade to premium" }));
    const retry = await offline.findByRole("button", { name: "Retry" });
    await waitFor(() => expect(retry).toBeEnabled());
    expect(offline.getByRole("alert")).toHaveTextContent("You already have a membership.");
    globalThis.fetch = runtimeFetch;
    fireEvent.click(retry);
    expect(await offline.findByRole("button", { name: "Open your page at Polar" })).toBeEnabled();
    expect(offline.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(online.getByRole("button", { name: "Upgrade to premium" }));
    expect(await online.findByRole("alert")).toHaveTextContent("You already have a membership.");
    expect(await online.findByRole("button", { name: "Open your page at Polar" })).toBeEnabled();
    expect(online.getByRole("button", { name: "Change to pro" })).toBeEnabled();
    expect(window.location.href).toBe(here.href);
  });

  it("can be used again when the member comes back from the provider", async () => {
    open(NEWCOMER);
    const button = await screen.findByRole("button", { name: "Upgrade to premium" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await act(waitForRuntimeRequests);
    // The first show of a page brings nothing back; a page from the cache of the browser does.
    act(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false })); });
    expect(button).toHaveTextContent("Starting…");
    act(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Upgrade to premium" })).toBeEnabled());
  });

  it("shows the plan and the payment together when the member comes back from the checkout", async () => {
    open(RETURNER);
    const button = await screen.findByRole("button", { name: "Upgrade to premium" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.getByText("free", { selector: "p.uppercase" })).toBeVisible();
    fireEvent.click(button);
    await act(waitForRuntimeRequests);
    act(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
    // The page asks at once. The plan would otherwise follow by itself about a minute later.
    expect(screen.getByText("Checking membership…")).toBeVisible();
    expect(await screen.findByText(/Paid subscription: PREMIUM · active · renews /)).toBeVisible();
    expect(await screen.findByText("premium", { selector: "p.uppercase" })).toBeVisible();
  });

  it("names the end of the period by the day where the member is", async () => {
    open(MEMBER);
    await screen.findByText(/Paid subscription: PREMIUM · active · renews /);
    const { current_period_end } = await api.billingSubscription();
    cleanup();
    await onAnotherDay(current_period_end!, async (day) => {
      open(MEMBER);
      expect(await screen.findByText(/Paid subscription: PREMIUM · active · renews /)).toHaveTextContent(`renews ${day}`);
    });
  });

  // The last test, because it changes the membership that the first ones use.
  it("shows how long a cancelled membership lasts", async () => {
    open(MEMBER);
    const cancel = await screen.findByRole("button", { name: "Cancel subscription" });
    // The second press of a double click comes before the button is disabled.
    act(() => { cancel.click(); cancel.click(); });
    const period = await screen.findByText(/active · cancelled, access until /);
    const { current_period_end } = await api.billingSubscription();
    expect(period).toHaveTextContent(`access until ${new Date(current_period_end!).toLocaleDateString("sv-SE")}`);
    expect(screen.queryByRole("button", { name: "Cancel subscription" })).not.toBeInTheDocument();
    expect(screen.getByText("premium", { selector: "p.uppercase" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Open your page at Polar" })).toBeEnabled();
  });
});

describe("a page that stays open while something changes elsewhere", () => {
  beforeAll(() => startRuntime("tests/e2e/serve_membership_runtime.py"));
  afterAll(stopRuntime);

  it.each([["focus", BUYER], ["online", RETURNER]])(
    "shows the payment with the new plan that was bought in another tab, on %s",
    async (event, account) => {
      open(account);
      const button = await screen.findByRole("button", { name: "Upgrade to premium" });
      await waitFor(() => expect(button).toBeEnabled());
      await api.createCheckout("PREMIUM", "monthly");
      act(() => { window.dispatchEvent(new Event(event)); });
      expect(await screen.findByText("premium", { selector: "p.uppercase" })).toBeVisible();
      expect(await screen.findByText(/Paid subscription: PREMIUM · active · renews /)).toBeVisible();
      expect(screen.getByRole("button", { name: "Open your page at Polar" })).toBeEnabled();
    },
  );

  it("leaves the payment and its buttons in place while both are read again", async () => {
    open(MEMBER);
    const portal = await screen.findByRole("button", { name: "Open your page at Polar" });
    const cancel = screen.getByRole("button", { name: "Cancel subscription" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Change to pro" })).toBeEnabled());
    portal.focus();
    act(() => { window.dispatchEvent(new Event("focus")); });
    expect(screen.getByText("Checking membership…")).toBeVisible();
    // A click that brings the window back has to reach the button it was made on.
    for (const button of [portal, cancel]) expect(button).toBeEnabled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Change to pro" })).toBeEnabled());
    for (const button of [portal, cancel]) expect(button).toBeInTheDocument();
    expect(portal).toHaveFocus();
  });

  it("takes the payment away when the provider knows no membership of the account", async () => {
    open(MEMBER);
    const button = await screen.findByRole("button", { name: "Open your page at Polar" });
    // Another tab signed in with an account that never paid, and this page has not heard of it yet.
    selectAccount(NEWCOMER);
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("There is no paid membership to change");
    await waitFor(() => expect(screen.queryByText(/Paid subscription/)).not.toBeInTheDocument());
    expect(button).not.toBeInTheDocument();
    expect(window.location.href).toBe(here.href);
  });

  it("cancels the membership of a member who leaves the page at once", async () => {
    const { unmount } = open(STRAY);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel subscription" }));
    unmount();
    await act(waitForRuntimeRequests);
    show();
    expect(await screen.findByText(/active · cancelled, access until /)).toBeVisible();
  });

  // The last test, because it ends the server of the others.
  it("says that the membership cannot be read and shows it again once the server answers", async () => {
    open(MEMBER);
    await screen.findByText(/Paid subscription: PREMIUM · active · renews /);
    await act(waitForRuntimeRequests);
    await act(stopRuntime);
    act(() => { window.dispatchEvent(new Event("focus")); });
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
    expect(screen.queryByText(/Paid subscription/)).not.toBeInTheDocument();
    // The page is opened once more by a link of the application, without its plans this time.
    cleanup();
    show();
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.queryByText("premium")).not.toBeInTheDocument();
    await act(() => startRuntime("tests/e2e/serve_membership_runtime.py"));
    act(() => { window.dispatchEvent(new Event("focus")); });
    expect(await screen.findByText(/Paid subscription: PREMIUM · active · renews /)).toBeVisible();
    expect(screen.getByText("premium")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("a server in demo mode", () => {
  beforeAll(() => startRuntime());
  afterAll(stopRuntime);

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
    const { invoices: [invoice] } = await api.billingInvoices();
    cleanup();
    await onAnotherDay(invoice.period_end, async (day) => {
      open(FREE);
      expect(await screen.findByText(day)).toBeVisible();
    });
  });
});
