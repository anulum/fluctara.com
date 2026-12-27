// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the membership / billing screen
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MembershipTier } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const membership = vi.hoisted(() => ({
  value: { tier: "FREE" },
  status: "ready",
  rereads: 0,
  refresh: vi.fn(),
}));
vi.mock("@/components/MembershipAccessProvider", () => ({ useMembershipAccess: () => membership }));
const apiMock = vi.hoisted(() => ({
  membershipTiers: vi.fn(),
  billingMode: vi.fn(),
  billingSubscription: vi.fn(),
  billingInvoices: vi.fn(),
  createCheckout: vi.fn(),
  completeCheckout: vi.fn(),
  cancelSubscription: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({
  api: apiMock,
  streamSrc: (u: string) => (/^https?:\/\//.test(u) ? u : `http://api${u}`),
}));

import MembershipPage from "./page";

function tier(name: string, level: number, monthly: number, yearly: number): MembershipTier {
  return {
    tier: name,
    level,
    monthly,
    yearly,
    currency: "chf",
    limits: {
      sessions_per_week: [3, null, null, 999][level],
      max_duration_min: [20, 60, 120, 999][level],
      device_integrations: [0, 3, null, 999][level],
      history_days: [7, 90, null, 9999][level],
    },
  };
}
const TIERS = {
  tiers: [
    tier("free", 0, 0, 0),
    tier("premium", 1, 9.99, 99.99),
    tier("pro", 2, 19.99, 199.99),
    tier("enterprise", 3, 0, 0),
  ],
};
const ACTIVE = {
  tier: "PREMIUM",
  status: "active",
  interval: "monthly",
  current_period_end: "2099-07-22T11:00:00+00:00",
  subscription_id: "sub1",
};
const GRANTED = {
  tier: "ENTERPRISE",
  status: "active",
  interval: "granted",
  subscription_id: "grant_1",
  source: "granted_access",
};

beforeEach(() => {
  membership.value = { tier: "FREE" };
  membership.status = "ready";
  membership.refresh.mockReset();
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.membershipTiers.mockReset().mockResolvedValue(TIERS);
  apiMock.billingMode.mockReset().mockResolvedValue({ live: false, mode: "demo" });
  apiMock.billingSubscription.mockReset().mockResolvedValue({ tier: "FREE", status: "none" });
  apiMock.billingInvoices.mockReset().mockResolvedValue({ invoices: [] });
  apiMock.createCheckout.mockReset().mockResolvedValue({
    session_id: "s1",
    url: "/billing/success?demo=true",
    amount_cents: 999,
    tier: "PREMIUM",
    interval: "monthly",
  });
  apiMock.completeCheckout.mockReset().mockResolvedValue(ACTIVE);
  apiMock.cancelSubscription.mockReset().mockResolvedValue({ ok: true });
});
afterEach(() => cleanup());

describe("MembershipPage", () => {
  it("names what each plan adds and where the terms of the last one are agreed", async () => {
    const [free, premium, , enterprise] = TIERS.tiers;
    apiMock.membershipTiers.mockResolvedValue({ tiers: [
      { ...free, limits: { ...free.limits, max_duration_min: null }, contact: null },
      { ...premium, features: [{ feature: "tab:analytics", title: "Analytics" }], contact: null },
      { ...enterprise, features: [], contact: "plans@example.test" },
    ] });
    render(<MembershipPage />);
    expect(await screen.findByText("Analytics")).toBeInTheDocument();
    expect(screen.getByText("Unlimited session length")).toBeInTheDocument();
    expect(screen.getByText("60 min max")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "plans@example.test" })).toHaveAttribute("href", "mailto:plans@example.test");
    expect(screen.queryByText("999 min max")).not.toBeInTheDocument();
  });

  it("keeps the terms and the withdrawal in reach while the membership cannot be read", async () => {
    apiMock.membershipTiers.mockRejectedValue(new Error("offline"));
    render(<MembershipPage />);
    expect(await screen.findByRole("alert")).toBeVisible();
    const contract = within(screen.getByRole("navigation", { name: "Contract" }));
    expect(contract.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Terms of sale", "https://fluctara.com/terms-of-sale/"],
      ["Statutory rights", "https://fluctara.com/statutory-rights/"],
      ["Withdraw from contract here", "http://api/api/v1/public-purchases/withdraw"],
    ]);
  });

  it("distinguishes unlimited allowances from high finite caps", async () => {
    apiMock.membershipTiers.mockResolvedValue({
      tiers: [{
        ...TIERS.tiers[2],
        limits: {
          sessions_per_week: null,
          max_duration_min: 120,
          device_integrations: 999,
          history_days: 9999,
        },
      }],
    });
    render(<MembershipPage />);
    expect(await screen.findByText("Unlimited sessions/week")).toBeInTheDocument();
    expect(screen.getByText("999 devices")).toBeInTheDocument();
    expect(screen.getByText("9999 days history")).toBeInTheDocument();
  });

  it("renders explicitly unlimited devices and history", async () => {
    apiMock.membershipTiers.mockResolvedValue({
      tiers: [{
        ...TIERS.tiers[2],
        limits: {
          sessions_per_week: null,
          max_duration_min: 120,
          device_integrations: null,
          history_days: null,
        },
      }],
    });
    render(<MembershipPage />);
    expect(await screen.findByText("Unlimited devices")).toBeInTheDocument();
    expect(screen.getByText("Unlimited history")).toBeInTheDocument();
  });

  it.each([undefined, -1, 1.5, "999", Number.NaN, Number.POSITIVE_INFINITY])(
    "does not treat invalid allowance %s as unlimited",
    async (allowance) => {
      apiMock.membershipTiers.mockResolvedValue({
        tiers: [{
          ...TIERS.tiers[1],
          limits: { ...TIERS.tiers[1].limits, sessions_per_week: allowance },
        }],
      });
      render(<MembershipPage />);
      expect(await screen.findByText("Unavailable sessions/week")).toBeInTheDocument();
      expect(screen.queryByText("Unlimited sessions/week")).not.toBeInTheDocument();
    },
  );

  it("formats the currency returned by the catalogue", async () => {
    apiMock.membershipTiers.mockResolvedValue({
      tiers: TIERS.tiers.map((t) => ({ ...t, currency: "eur" })),
    });
    render(<MembershipPage />);
    expect(await screen.findByText("EUR 9.99/mo")).toBeInTheDocument();
    expect(screen.queryByText("CHF 9.99/mo")).not.toBeInTheDocument();
  });

  it.each([undefined, "", "CHF-invalid"])(
    "blocks an upgrade when the catalogue currency is %s",
    async (currency) => {
      apiMock.membershipTiers.mockResolvedValue({
        tiers: TIERS.tiers.map((t) => ({ ...t, currency })),
      });
      render(<MembershipPage />);
      expect(await screen.findAllByText("Price unavailable")).toHaveLength(2);
      expect(screen.getByRole("button", { name: "Upgrade to premium" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Upgrade to pro" })).toBeDisabled();
      expect(apiMock.createCheckout).not.toHaveBeenCalled();
    },
  );

  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<MembershipPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<MembershipPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("renders the tiers, demo badge and free as the current plan", async () => {
    render(<MembershipPage />);
    expect(await screen.findByText("CHF 9.99/mo")).toBeInTheDocument();
    expect(screen.getByText("CHF 19.99/mo")).toBeInTheDocument();
    expect(screen.getByText("Demo billing")).toBeInTheDocument();
    // The banner label plus the badge on the free tier card.
    expect(screen.getAllByText("Current plan")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Upgrade to premium" })).toBeInTheDocument();
    // Enterprise is zero-priced but bespoke, not free, and has no self-serve button.
    expect(screen.getByText("Custom")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upgrade to enterprise" })).not.toBeInTheDocument();
  });

  it("switches prices to yearly", async () => {
    const user = userEvent.setup();
    render(<MembershipPage />);
    await screen.findByText("CHF 9.99/mo");
    await user.click(screen.getByRole("button", { name: "yearly" }));
    expect(screen.getByText("CHF 99.99/yr")).toBeInTheDocument();
    expect(screen.getByText("CHF 199.99/yr")).toBeInTheDocument();
  });

  it("upgrades in demo mode by completing the checkout directly", async () => {
    apiMock.billingSubscription
      .mockResolvedValueOnce({ tier: "FREE", status: "none" })
      .mockResolvedValue(ACTIVE);
    apiMock.billingInvoices.mockResolvedValue({
      invoices: [
        { invoice_id: "i1", amount_cents: 999, currency: "chf", status: "paid", period_end: "2026-07-22T11:00:00+00:00" },
      ],
    });
    const user = userEvent.setup();
    render(<MembershipPage />);
    await user.click(await screen.findByRole("button", { name: "Upgrade to premium" }));
    expect(apiMock.createCheckout).toHaveBeenCalledWith("PREMIUM", "monthly");
    expect(apiMock.completeCheckout).toHaveBeenCalledWith("s1");
    expect(await screen.findByRole("button", { name: "Cancel subscription" })).toBeInTheDocument();
    expect(screen.getByText(/renews 2099-07-22/)).toBeInTheDocument();
    expect(screen.getByText("CHF 9.99")).toBeInTheDocument();
  });

  it.each([
    "https://polar.sh/checkout/polar_c_example",
    "https://sandbox.polar.sh/checkout/polar_c_example",
  ])("redirects to the Polar checkout %s in live mode without completing", async (checkoutUrl) => {
    apiMock.billingMode.mockResolvedValue({ live: true, mode: "live", provider: "polar" });
    apiMock.createCheckout.mockResolvedValue({
      session_id: "s1",
      url: checkoutUrl,
      amount_cents: 999,
      currency: "chf",
      tier: "PREMIUM",
      interval: "monthly",
    });
    const original = window.location;
    Object.defineProperty(window, "location", { value: { href: "" }, writable: true });
    try {
      const user = userEvent.setup();
      render(<MembershipPage />);
      await user.click(await screen.findByRole("button", { name: "Upgrade to premium" }));
      expect(await screen.findByText("Live polar billing")).toBeInTheDocument();
      expect(window.location.href).toBe(checkoutUrl);
      expect(apiMock.completeCheckout).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Starting…" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Upgrade to pro" })).toBeDisabled();
    } finally {
      Object.defineProperty(window, "location", { value: original, writable: true });
    }
  });

  it.each([
    "https://example.invalid/checkout/polar_c_example",
    "https://polar.sh/pricing",
    "http://polar.sh/checkout/polar_c_example",
  ])("rejects a live checkout outside the supported Polar session destinations", async (checkoutUrl) => {
    apiMock.billingMode.mockResolvedValue({ live: true, mode: "live", provider: "polar" });
    apiMock.createCheckout.mockResolvedValue({
      session_id: "s1",
      url: checkoutUrl,
      amount_cents: 999,
      currency: "chf",
      tier: "PREMIUM",
      interval: "monthly",
    });
    const original = window.location;
    Object.defineProperty(window, "location", { value: { href: "" }, writable: true });
    try {
      const user = userEvent.setup();
      render(<MembershipPage />);
      await user.click(await screen.findByRole("button", { name: "Upgrade to premium" }));
      expect(await screen.findByText("The payment provider returned an unexpected address")).toBeInTheDocument();
      expect(window.location.href).toBe("");
      expect(apiMock.completeCheckout).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, "location", { value: original, writable: true });
    }
  });

  it("does not offer a new checkout in unqualified Stripe-only mode", async () => {
    apiMock.billingMode.mockResolvedValue({ live: true, mode: "live", provider: "stripe" });
    render(<MembershipPage />);
    expect(await screen.findByText("New checkout unavailable")).toBeInTheDocument();
    expect(
      screen.getByText("New memberships require Polar checkout. Stripe checkout is not available yet."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upgrade to premium" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Upgrade to pro" })).toBeDisabled();
    expect(apiMock.createCheckout).not.toHaveBeenCalled();
  });

  it("cancels an active subscription", async () => {
    apiMock.billingSubscription
      .mockResolvedValueOnce(ACTIVE)
      .mockResolvedValue({ tier: "FREE", status: "canceled" });
    const user = userEvent.setup();
    render(<MembershipPage />);
    await user.click(await screen.findByRole("button", { name: "Cancel subscription" }));
    expect(apiMock.cancelSubscription).toHaveBeenCalled();
  });

  it("shows granted access without a cancel-subscription action", async () => {
    apiMock.billingSubscription.mockResolvedValue(GRANTED);
    render(<MembershipPage />);
    expect(await screen.findByText(/granted access/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel subscription" })).not.toBeInTheDocument();
  });

  it("surfaces a load failure", async () => {
    apiMock.membershipTiers.mockRejectedValueOnce(new Error("plans down"));
    render(<MembershipPage />);
    expect(await screen.findByText("plans down")).toBeInTheDocument();
  });

  it("surfaces an upgrade failure", async () => {
    apiMock.createCheckout.mockRejectedValueOnce(new Error("card declined"));
    const user = userEvent.setup();
    render(<MembershipPage />);
    await user.click(await screen.findByRole("button", { name: "Upgrade to premium" }));
    expect(await screen.findByText("card declined")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error upgrade failure", async () => {
    apiMock.createCheckout.mockRejectedValueOnce("x");
    const user = userEvent.setup();
    render(<MembershipPage />);
    await user.click(await screen.findByRole("button", { name: "Upgrade to premium" }));
    expect(await screen.findByText("Could not start checkout")).toBeInTheDocument();
  });

  it("surfaces a cancel failure", async () => {
    apiMock.billingSubscription.mockResolvedValue(ACTIVE);
    apiMock.cancelSubscription.mockRejectedValueOnce(new Error("billing locked"));
    const user = userEvent.setup();
    render(<MembershipPage />);
    await user.click(await screen.findByRole("button", { name: "Cancel subscription" }));
    expect(await screen.findByText("billing locked")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error cancel failure", async () => {
    apiMock.billingSubscription.mockResolvedValue(ACTIVE);
    apiMock.cancelSubscription.mockRejectedValueOnce("x");
    const user = userEvent.setup();
    render(<MembershipPage />);
    await user.click(await screen.findByRole("button", { name: "Cancel subscription" }));
    expect(await screen.findByText("Could not cancel")).toBeInTheDocument();
  });
});


describe("membership operation admission", () => {
  it("shows unavailable membership and retries without inventing Free", async () => {
    apiMock.billingSubscription.mockRejectedValueOnce(new Error("Membership verification unavailable"));
    const user = userEvent.setup();
    render(<MembershipPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Membership verification unavailable");
    expect(screen.getByText("free", { selector: "p.uppercase" })).toBeInTheDocument();
    expect(screen.getAllByText("Current plan")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Upgrade to premium" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Upgrade to pro" })).toBeDisabled();
    apiMock.billingSubscription.mockResolvedValue(ACTIVE);
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Cancel subscription" })).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(apiMock.createCheckout).not.toHaveBeenCalled();
  });

  it("blocks all competing purchases and interval changes until checkout fails", async () => {
    let reject!: (reason: Error) => void;
    apiMock.createCheckout.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    const user = userEvent.setup();
    render(<MembershipPage />);
    await user.click(await screen.findByRole("button", { name: "Upgrade to premium" }));
    const pro = screen.getByRole("button", { name: "Upgrade to pro" });
    expect(pro).toBeDisabled();
    expect(screen.getByRole("button", { name: "yearly" })).toBeDisabled();
    await user.click(pro);
    expect(apiMock.createCheckout).toHaveBeenCalledTimes(1);
    await act(async () => reject(new Error("Try again")));
    expect(await screen.findByRole("alert")).toHaveTextContent("Try again");
    expect(pro).toBeEnabled();
    await user.click(pro);
    expect(apiMock.createCheckout).toHaveBeenCalledTimes(2);
  });

  it("blocks an upgrade while cancellation waits", async () => {
    apiMock.billingSubscription.mockResolvedValue(ACTIVE);
    let resolve!: () => void;
    apiMock.cancelSubscription.mockImplementationOnce(() => new Promise<void>((done) => { resolve = done; }));
    const user = userEvent.setup();
    render(<MembershipPage />);
    await user.click(await screen.findByRole("button", { name: "Cancel subscription" }));
    expect(screen.getByRole("button", { name: "Upgrade to pro" })).toBeDisabled();
    await act(async () => resolve());
    expect(screen.getByRole("button", { name: "Upgrade to pro" })).toBeEnabled();
  });
});


it("drops the previous account's membership when the signed-in account changes", async () => {
  apiMock.billingSubscription.mockResolvedValueOnce(ACTIVE);
  const { rerender } = render(<MembershipPage />);
  expect(await screen.findByRole("button", { name: "Cancel subscription" })).toBeEnabled();
  let resolve!: (value: { tier: string; status: string }) => void;
  apiMock.billingSubscription.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  membership.status = "loading";
  authState.user = { id: "2", email: "second@fluctara.test", display_name: "Second" };
  rerender(<MembershipPage />);
  expect(screen.getByText("Checking membership…")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Cancel subscription" })).not.toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Upgrade to pro" })).toBeDisabled();
  membership.status = "ready";
  await act(async () => resolve({ tier: "FREE", status: "none" }));
  expect(screen.getByRole("button", { name: "Upgrade to pro" })).toBeEnabled();
});


it("does not continue a delayed checkout after the account signs out", async () => {
  let resolve!: (value: { session_id: string; url: string }) => void;
  apiMock.createCheckout.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  const user = userEvent.setup();
  const { rerender } = render(<MembershipPage />);
  await user.click(await screen.findByRole("button", { name: "Upgrade to premium" }));
  authState.user = null;
  rerender(<MembershipPage />);
  await act(async () => resolve({ session_id: "old-account", url: "/billing/success?demo=true" }));
  expect(apiMock.completeCheckout).not.toHaveBeenCalled();
  expect(router.replace).toHaveBeenCalledWith("/login");
});


it("shows the effective grant while retaining the lower paid cancellation", async () => {
  membership.value = { tier: "PRO" };
  apiMock.billingSubscription.mockResolvedValue(ACTIVE);
  render(<MembershipPage />);
  expect(await screen.findByText("pro", { selector: "p.uppercase" })).toBeInTheDocument();
  expect(await screen.findByText(/Paid subscription: PREMIUM/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cancel subscription" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Upgrade to pro" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Upgrade to premium" })).not.toBeInTheDocument();
});

it("never enables checkout from an unavailable effective membership", async () => {
  membership.status = "error";
  apiMock.billingSubscription.mockResolvedValue(ACTIVE);
  render(<MembershipPage />);
  expect(await screen.findByText("Membership unavailable")).toBeInTheDocument();
  // The tiers load on their own, after the membership status is known.
  expect(await screen.findByRole("button", { name: "Upgrade to pro" })).toBeDisabled();
  await userEvent.setup().click(screen.getByRole("button", { name: "Retry" }));
  expect(membership.refresh).toHaveBeenCalledOnce();
  expect(apiMock.createCheckout).not.toHaveBeenCalled();
});


it("keeps an expired paid record distinct from effective Free access", async () => {
  apiMock.billingSubscription.mockResolvedValue({ ...ACTIVE, current_period_end: "2000-01-01T00:00:00Z" });
  render(<MembershipPage />);
  expect(await screen.findByText(/period ended 2000-01-01/)).toBeInTheDocument();
  expect(screen.getByText("free", { selector: "p.uppercase" })).toBeInTheDocument();
  expect(screen.queryByText(/renews 2000/)).not.toBeInTheDocument();
});

it("discards a stale load resolution and rejection after Retry succeeds", async () => {
  membership.status = "error";
  let resolveFirstTiers!: (value: typeof TIERS) => void;
  const firstTiers = new Promise<typeof TIERS>((resolve) => {
    resolveFirstTiers = resolve;
  });
  let rejectSecondTiers!: (reason?: unknown) => void;
  const secondTiers = new Promise<typeof TIERS>((_, reject) => {
    rejectSecondTiers = reject;
  });
  apiMock.membershipTiers
    .mockReturnValueOnce(firstTiers)
    .mockReturnValueOnce(secondTiers)
    .mockResolvedValueOnce(TIERS);
  apiMock.billingSubscription
    .mockResolvedValueOnce(ACTIVE)
    .mockResolvedValueOnce({ tier: "FREE", status: "none" });

  const user = userEvent.setup();
  render(<MembershipPage />);
  await user.click(await screen.findByRole("button", { name: "Retry" }));
  await user.click(screen.getByRole("button", { name: "Retry" }));

  expect(await screen.findByRole("button", { name: "Cancel subscription" })).toBeInTheDocument();

  await act(async () => {
    resolveFirstTiers({ tiers: [tier("free", 0, 0, 0)] });
    await firstTiers;
    rejectSecondTiers(new Error("stale catalogue outage"));
    await secondTiers.catch(() => undefined);
  });

  expect(screen.getByRole("button", { name: "Cancel subscription" })).toBeInTheDocument();
  expect(screen.getByText("CHF 9.99/mo")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("discards a stale subscription refresh resolution and rejection after Retry succeeds", async () => {
  membership.status = "error";
  let resolveFirstSub!: (value: { tier: string; status: string }) => void;
  const firstSub = new Promise<{ tier: string; status: string }>((resolve) => {
    resolveFirstSub = resolve;
  });
  let rejectSecondSub!: (reason?: unknown) => void;
  const secondSub = new Promise<{ tier: string; status: string }>((_, reject) => {
    rejectSecondSub = reject;
  });
  apiMock.billingSubscription
    .mockReturnValueOnce(firstSub)
    .mockReturnValueOnce(secondSub)
    .mockResolvedValueOnce(ACTIVE);

  const user = userEvent.setup();
  render(<MembershipPage />);
  await user.click(await screen.findByRole("button", { name: "Retry" }));
  await user.click(screen.getByRole("button", { name: "Retry" }));

  expect(await screen.findByRole("button", { name: "Cancel subscription" })).toBeInTheDocument();

  await act(async () => {
    resolveFirstSub({ tier: "FREE", status: "none" });
    await firstSub;
    rejectSecondSub(new Error("stale billing outage"));
    await secondSub.catch(() => undefined);
  });

  expect(screen.getByRole("button", { name: "Cancel subscription" })).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("ignores delayed checkout and cancellation rejections after sign-out", async () => {
  let rejectCheckout!: (reason?: unknown) => void;
  const pendingCheckout = new Promise<never>((_, reject) => {
    rejectCheckout = reject;
  });
  apiMock.createCheckout.mockReturnValueOnce(pendingCheckout);
  const user = userEvent.setup();
  const { rerender } = render(<MembershipPage />);
  await user.click(await screen.findByRole("button", { name: "Upgrade to premium" }));
  authState.user = null;
  rerender(<MembershipPage />);
  await act(async () => {
    rejectCheckout(new Error("late checkout failure"));
    await pendingCheckout.catch(() => undefined);
  });
  cleanup();

  authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
  apiMock.billingSubscription.mockResolvedValue(ACTIVE);
  let rejectCancel!: (reason?: unknown) => void;
  const pendingCancel = new Promise<never>((_, reject) => {
    rejectCancel = reject;
  });
  apiMock.cancelSubscription.mockReturnValueOnce(pendingCancel);
  const { rerender: rerenderSecond } = render(<MembershipPage />);
  await user.click(await screen.findByRole("button", { name: "Cancel subscription" }));
  authState.user = null;
  rerenderSecond(<MembershipPage />);
  await act(async () => {
    rejectCancel(new Error("late cancel failure"));
    await pendingCancel.catch(() => undefined);
  });
  expect(router.replace).toHaveBeenCalledWith("/login");
});
