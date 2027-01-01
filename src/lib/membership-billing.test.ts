// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2027 Miroslav Šotek. All rights reserved.
// © Code 2020–2027 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Billing actions and dates for a member reading their plan
import { describe, expect, it } from "vitest";
import type { Subscription } from "./api-client/membership";
import { membershipBilling } from "./membership-billing";

const end = "2041-03-01T00:30:00+02:00";
const day = new Date(end).toLocaleDateString("sv-SE");
const trial: Subscription = { tier: "PRO", status: "trialing", current_period_end: end };

describe("Membership billing", () => {
  it("routes a running trial to Polar and shows the trial end on the member's local day", () => {
    expect(membershipBilling(trial, "polar", false)).toEqual({
      description: `PRO trial · ends ${day}`,
      usePortal: true,
      canCancel: true,
    });
  });

  it("keeps the portal for a scheduled cancellation without offering to cancel twice", () => {
    const ending = { ...trial, canceled_at: "2041-02-22T10:00:00Z" };
    expect(membershipBilling(ending, "polar", false)).toEqual({
      description: `PRO trial · cancelled, access until ${day}`,
      usePortal: true,
      canCancel: false,
    });
  });

  it("distinguishes an elapsed trial still reported by Polar from an active one", () => {
    expect(membershipBilling(trial, "polar", true)).toEqual({
      description: `PRO trial · ended ${day}`,
      usePortal: true,
      canCancel: false,
    });
  });

  it.each([
    null,
    "",
    "bad",
    "0000-01-01T12:00:00Z",
    "2041-03-01T24:00:00Z",
    "2041-03-01T00:30:00",
    "2041-15-01T00:30:00Z",
    "2041-02-29T00:30:00+02:00",
  ])(
    "does not guess a trial date from %j",
    (value) => {
      const record = { ...trial, current_period_end: value };
      const summary = membershipBilling(record, "polar", false);
      expect(summary.description).toBe("PRO trial · end date unavailable");
      expect(summary.usePortal).toBe(true);
    },
  );

  it("does not describe a trial that ended without payment as a purchase", () => {
    const record = { ...trial, status: "trial_ended" };
    expect(membershipBilling(record, "polar", true)).toEqual({
      description: "PRO trial · ended",
      usePortal: false,
      canCancel: false,
    });
  });

  it("reports the end of a paid period separately from a trial", () => {
    const record = { ...trial, status: "canceled" };
    expect(membershipBilling(record, "demo", false)).toEqual({
      description: `Paid subscription: PRO · canceled · period ends ${day}`,
      usePortal: false,
      canCancel: false,
    });
    const paid = { ...trial, status: "active" };
    expect(membershipBilling(paid, "polar", true).description).toContain(`period ended ${day}`);
    const undated = { ...paid, current_period_end: null };
    expect(membershipBilling(undated, "demo", false).description).toBe("Paid subscription: PRO · active");
  });

  it("keeps a paid renewal separate from a trial and from an operator grant", () => {
    const paid = { ...trial, status: "active" };
    expect(membershipBilling(paid, "polar", false)).toEqual({
      description: `Paid subscription: PRO · active · renews ${day}`,
      usePortal: true,
      canCancel: true,
    });
    const grant = { tier: "ENTERPRISE", status: "active", source: "granted_access" };
    expect(membershipBilling(grant, "polar", false)).toEqual({
      description: "Operator granted access",
      usePortal: false,
      canCancel: false,
    });
  });

  it("never sends a demo account or an account without a subscription to Polar", () => {
    for (const provider of ["demo", "stripe"]) {
      const record = membershipBilling(trial, provider, false);
      expect(record.usePortal).toBe(false);
      expect(record.canCancel).toBe(false);
    }
    for (const record of [null, { tier: "FREE", status: "none" }]) {
      expect(membershipBilling(record, "polar", false)).toEqual({
        description: null,
        usePortal: false,
        canCancel: false,
      });
    }
  });
});
