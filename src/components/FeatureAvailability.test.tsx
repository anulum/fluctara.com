// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Feature maturity and membership presentation tests
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FEATURES } from "@/lib/features";
import { FeatureAvailability } from "./FeatureAvailability";

vi.mock("@/lib/auth", () => ({ useAuth: () => ({
  user: { id: "member", email: "member@example.test", display_name: "Member" }, hydrated: true,
}) }));

afterEach(cleanup);

describe("feature availability presentation", () => {
  it("keeps available account tools free of preview and membership claims", () => {
    const feature = FEATURES.find((entry) => entry.key === "library")!;
    const { container } = render(<FeatureAvailability feature={feature} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("labels a workspace preview without asserting a runtime is configured", () => {
    render(<FeatureAvailability feature={FEATURES.find((entry) => entry.key === "studio")!} />);
    expect(screen.getByText(/Preview · runtime availability still needs verification/)).toBeInTheDocument();
  });
  it("does not infer paid eligibility for an experimental device workspace", () => {
    render(<FeatureAvailability feature={FEATURES.find((entry) => entry.key === "devices")!} />);
    expect(screen.getByText(/Lab · experimental workspace/)).toBeInTheDocument();
    expect(screen.getByText("Membership eligibility not verified.")).toBeInTheDocument();
  });
});

/** Backend eligibility responses affect labels, never the runtime maturity label. */
describe("feature membership labels", () => {
  it.each([true, false])("keeps lab status when membership eligibility is %s", async (eligible) => {
    const { api } = await import("@/lib/api");
    const { MembershipAccessProvider } = await import("./MembershipAccessProvider");
    const request = vi.spyOn(api, "membershipAccess").mockResolvedValue({
      schema_version: "membership-access.v1", user_id: "member", tier: eligible ? "PRO" : "FREE",
      listening: { tier: eligible ? "PRO" : "FREE", max_duration_s: 1200, sessions_per_week: 3, offline_allowed: false, valid_until: null },
      features: { device_integration: { feature: "device_integration", minimum_tier: "PREMIUM", eligible } },
    });
    try {
      render(<MembershipAccessProvider><FeatureAvailability feature={FEATURES.find((entry) => entry.key === "devices")!} /></MembershipAccessProvider>);
      expect(await screen.findByText(eligible ? /included in your membership/ : /outside your current membership/)).toBeInTheDocument();
      expect(screen.getByText(/Lab · experimental workspace/)).toBeInTheDocument();
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      cleanup();
      render(<MembershipAccessProvider><FeatureAvailability feature={FEATURES.find((entry) => entry.key === "devices")!} linkPlans /></MembershipAccessProvider>);
      await screen.findByText(eligible ? /included in your membership/ : /What you have stored stays yours/);
      expect(screen.queryAllByRole("link", { name: "Compare the plans" }).map((link) => link.getAttribute("href"))).toEqual(eligible ? [] : ["/membership"]);
    } finally { cleanup(); request.mockRestore(); }
  });
});
