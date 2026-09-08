// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Membership UI response ordering and recovery tests
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { MembershipAccessProvider, useMembershipAccess } from "@/components/MembershipAccessProvider";
import type { MembershipAccess, MembershipName } from "@/lib/membership-access";

const identity = vi.hoisted(() => ({ user: { id: "first" } as { id: string } | null, hydrated: true, path: "/session" }));
vi.mock("@/lib/auth", () => ({ useAuth: () => identity }));
vi.mock("next/navigation", () => ({ usePathname: () => identity.path }));

/** Render the production provider's public account state and recovery action. */
function Account() {
  const { value, status, refresh } = useMembershipAccess();
  return <><output>{status}:{value?.tier ?? "unknown"}</output><button onClick={refresh}>Retry</button></>;
}

/** Controlled response ordering is transport fault injection, not billing qualification. */
function projection(user_id = "first", tier: MembershipName = "PRO"): MembershipAccess {
  return { schema_version: "membership-access.v1", user_id, tier,
    listening: { tier, max_duration_s: 7200, sessions_per_week: null, offline_allowed: true, valid_until: null },
    features: {},
  };
}

beforeEach(() => {
  identity.user = { id: "first" };
  identity.hydrated = true;
  identity.path = "/session";
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("membership provider lifecycle", () => {
  it("shares one request between consumers and forgets rights immediately on account change", async () => {
    let finish: (value: MembershipAccess) => void = () => { throw new Error("Request not started"); };
    const request = vi.spyOn(api, "membershipAccess").mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const tree = () => <MembershipAccessProvider><Account /><Account /></MembershipAccessProvider>;
    const view = render(tree());
    expect(request).toHaveBeenCalledTimes(1);
    const old = finish;
    identity.user = { id: "second" };
    view.rerender(tree());
    expect(screen.getAllByText("loading:unknown")).toHaveLength(2);
    await act(async () => { old(projection()); });
    expect(screen.queryByText("ready:PRO")).not.toBeInTheDocument();
    await act(async () => { finish(projection("second", "FREE")); });
    expect(screen.getAllByText("ready:FREE")).toHaveLength(2);
    identity.user = null;
    view.rerender(tree());
    expect(screen.getAllByText("guest:unknown")).toHaveLength(2);
  });

  it("does not refresh membership for a signed-out account", async () => {
    identity.user = null;
    const request = vi.spyOn(api, "membershipAccess");
    render(<MembershipAccessProvider><Account /></MembershipAccessProvider>);
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry" }));
    expect(request).not.toHaveBeenCalled();
    expect(screen.getByText("guest:unknown")).toBeInTheDocument();
  });

  it("keeps errors unknown, recovers on retry and invalidates on offline", async () => {
    const request = vi.spyOn(api, "membershipAccess").mockRejectedValueOnce(new Error("Provider unavailable")).mockResolvedValue(projection());
    render(<MembershipAccessProvider><Account /></MembershipAccessProvider>);
    expect(await screen.findByText("error:unknown")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("ready:PRO")).toBeInTheDocument();
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(screen.getByText("error:unknown")).toBeInTheDocument();
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(await screen.findByText("ready:PRO")).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("refuses incompatible or cross-account wire responses", async () => {
    vi.spyOn(api, "membershipAccess").mockResolvedValue(projection("someone-else"));
    render(<MembershipAccessProvider><Account /></MembershipAccessProvider>);
    expect(await screen.findByText("error:unknown")).toBeInTheDocument();
  });

  it("revalidates on direct route changes and rejects an obsolete failure", async () => {
    let rejectOld: (reason: Error) => void = () => { throw new Error("Request not started"); };
    vi.spyOn(api, "membershipAccess").mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectOld = reject; })).mockResolvedValue(projection());
    const view = render(<MembershipAccessProvider><Account /></MembershipAccessProvider>);
    identity.path = "/discover";
    view.rerender(<MembershipAccessProvider><Account /></MembershipAccessProvider>);
    expect(await screen.findByText("ready:PRO")).toBeInTheDocument();
    await act(async () => { rejectOld(new Error("old failure")); });
    expect(screen.getByText("ready:PRO")).toBeInTheDocument();
  });

  it("waits for authenticated hydration and revalidates at paid expiry", async () => {
    identity.hydrated = false;
    const expiring = projection();
    expiring.listening.valid_until = new Date(Date.now() + 2000).toISOString();
    const request = vi.spyOn(api, "membershipAccess").mockResolvedValueOnce(expiring).mockResolvedValue(projection("first", "FREE"));
    const view = render(<MembershipAccessProvider><Account /></MembershipAccessProvider>);
    expect(request).not.toHaveBeenCalled();
    identity.hydrated = true;
    view.rerender(<MembershipAccessProvider><Account /></MembershipAccessProvider>);
    await waitFor(() => expect(screen.getByText("ready:FREE")).toBeInTheDocument(), { timeout: 4000 });
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("refreshes a lifetime grant at the server policy freshness boundary", async () => {
    const expiring = { ...projection(), refresh_after: new Date(Date.now() + 1200).toISOString() };
    const request = vi.spyOn(api, "membershipAccess").mockResolvedValueOnce(expiring).mockRejectedValue(new Error("Policy unavailable"));
    render(<MembershipAccessProvider><Account /></MembershipAccessProvider>);
    expect(await screen.findByText("ready:PRO")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("error:unknown")).toBeInTheDocument(), { timeout: 3000 });
    expect(request).toHaveBeenCalledTimes(2);
  });

});
